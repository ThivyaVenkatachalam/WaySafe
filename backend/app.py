"""WAYSAFE Flask API: /api/area, /api/routes, /api/assess, /api/reports, /api/admin/*"""
import json, math, os, sqlite3, sys, uuid
import psycopg
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from functools import wraps
from flask import Flask, request, jsonify, g, send_from_directory
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.security import generate_password_hash, check_password_hash
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
import config
from data.store import Store
from gemini_classifier import classify_road_hazard, GeminiClassificationError
from scoring import route_scorer as rs, freshness as fr, recurring as rc

def create_app(db_path=None, seed=True):
    if db_path is None and config.DATABASE_URL:
        from data.postgres_store import PostgresStore
        store = PostgresStore(config.DATABASE_URL, seed)
    else:
        store = Store(db_path or config.DB_PATH, seed)
    area = store.area; segs = {s["id"]: s for s in area["segments"]}
    if config.PHOTO_STORAGE not in ("local", "cloudinary"):
        raise ValueError("WAYSAFE_PHOTO_STORAGE must be local or cloudinary")
    if config.PHOTO_STORAGE == "cloudinary":
        import cloudinary
        import cloudinary.exceptions
        import cloudinary.uploader
        settings = cloudinary.config()
        if not all((settings.cloud_name, settings.api_key, settings.api_secret)):
            raise ValueError("Cloudinary credentials must be configured using CLOUDINARY_URL")
    os.makedirs(config.UPLOAD_DIR, exist_ok=True)
    app = Flask(__name__, static_folder=os.path.join(config.BASE, "..", "frontend", "dist"), static_url_path="")
    app.config["MAX_CONTENT_LENGTH"] = config.MAX_UPLOAD_BYTES
    @app.errorhandler(RequestEntityTooLarge)
    def request_too_large(_error):
        return jsonify(error="photo exceeds 5 MB limit"), 413
    try:
        from flask_cors import CORS; CORS(app, resources={r"/api/*": {"origins": ["http://localhost:5173", "http://127.0.0.1:5173"]}})
    except ImportError: pass
    ser = URLSafeTimedSerializer(config.SECRET)

    def user():
        h = request.headers.get("Authorization", "")
        try: return ser.loads(h[7:], max_age=86400 * 7) if h.startswith("Bearer ") else None
        except (BadSignature, SignatureExpired): return None
    def need(role=None):
        def deco(f):
            @wraps(f)
            def w(*a, **k):
                u = user()
                if not u: return jsonify(error="login required"), 401
                if role and u["role"] != role: return jsonify(error="admin only"), 403
                g.user = u; return f(*a, **k)
            return w
        return deco
    def tok(r): return jsonify(token=ser.dumps({"id": r["id"], "email": r["email"], "role": r["role"]}), role=r["role"])
    @app.post("/api/register")
    def register():
        j = request.get_json(force=True, silent=True) or {}; e, p = str(j.get("email", "")).strip().lower(), str(j.get("password", ""))
        if "@" not in e or len(p) < 8: return jsonify(error="valid email and 8+ character password required"), 400
        if store.user(e): return jsonify(error="email already registered"), 409
        return tok({"id": store.add_user(e, generate_password_hash(p)), "email": e, "role": "user"})
    @app.post("/api/login")
    def login():
        j = request.get_json(force=True, silent=True) or {}; r = store.user(str(j.get("email", "")).lower())
        return tok(r) if r and check_password_hash(r["pw"], str(j.get("password", ""))) else (jsonify(error="invalid credentials"), 401)

    # ---- assessments ----
    def route_out(r, profile, reports):
        pts = rs.route_geometry(segs, r)
        return dict(id=r["id"], name=r["name"], from_id=r["from"], to_id=r["to"], coords=pts, **rs.score(pts, reports, profile, [segs[s] for s in r["segments"]]))
    def stop_out(s, profile, reports):
        p = (s["lat"], s["lon"])
        return dict(s, **rs.score([p, (p[0] + 1e-5, p[1] + 1e-5)], reports, profile, [segs[s["segment"]]], config.STOP_RADIUS_M))
    def prof(): return request.args.get("profile", "ped")
    @app.get("/api/area")
    def get_area():
        rp = store.active()
        return jsonify(name=area["name"], notice=area["_notice"], center=area["center"], stops=[stop_out(s, prof(), rp) for s in area["stops"]],
                       segments=[{k: s[k] for k in ("id", "name", "pts", "attrs", "last_surveyed")} for s in area["segments"]])
    @app.get("/api/routes")
    def get_routes():
        rp = store.active(); f, t = request.args.get("from"), request.args.get("to")
        return jsonify([route_out(r, prof(), rp) for r in area["routes"] if (not f or r["from"] == f) and (not t or r["to"] == t)])
    @app.post("/api/assess")
    def assess():
        j = request.get_json(force=True, silent=True) or {}
        try: pts = [(float(a), float(b)) for a, b in j.get("coords") or []]
        except (TypeError, ValueError): return jsonify(error="coords must be [[lat,lon],...]"), 400
        if len(pts) < 2: return jsonify(error="at least 2 points"), 400
        if any(not math.isfinite(lat) or not math.isfinite(lon) or not (-90 <= lat <= 90 and -180 <= lon <= 180) for lat, lon in pts):
            return jsonify(error="invalid route coordinates"), 400
        return jsonify(rs.score(pts, store.active(), j.get("profile", "ped")))   # no baseline survey -> flagged as missing data
    def affected(rid, profile="ped"):
        r = store.report(rid); rp = store.active(); a = rc.affected(area, segs, r)
        brief = lambda o: {k: o[k] for k in ("id", "name", "score", "label", "data_confidence")}
        return {"routes": [brief(route_out(x, profile, rp)) for x in area["routes"] if x["id"] in a["routes"]],
                "stops": [brief(stop_out(x, profile, rp)) for x in area["stops"] if x["id"] in a["stops"]]}

    # ---- reports ----
    def rep(r):
        photo = r["photo"]
        if photo and photo.startswith("cloudinary:"):
            photo = json.loads(photo[len("cloudinary:"):])["url"]
        elif photo:
            photo = f"/uploads/{photo}"
        d = dict(r, effective_status=fr.effective_status(r), photo=photo); d.pop("user_id", None); return d
    @app.get("/api/photo-storage")
    def photo_storage(): return jsonify(provider=config.PHOTO_STORAGE)
    @app.get("/api/categories")
    def cats(): return jsonify({k: {"validity_days": v[1], "group": v[2]} for k, v in config.CATS.items()})
    @app.get("/api/reports")
    def list_reports(): return jsonify([rep(r) for r in store.reports()])
    @app.get("/api/reports/<int:rid>/history")
    def history(rid): return jsonify(store.history(rid))
    @app.post("/api/reports")
    @need()
    def create_report():
        f = request.form if request.form else (request.get_json(silent=True) or {})
        try: cat, sev, lat, lon = f.get("category"), int(f.get("severity", 3)), float(f["lat"]), float(f["lon"])
        except (KeyError, TypeError, ValueError): return jsonify(error="category, severity, lat, lon required"), 400
        if cat not in config.CATS or not 1 <= sev <= 5 or not (-90 <= lat <= 90 and -180 <= lon <= 180): return jsonify(error="invalid category, severity or coordinates"), 400
        photo, file = None, request.files.get("photo")
        if file and file.filename:
            ext = file.filename.rsplit(".", 1)[-1].lower()
            if ext not in config.ALLOWED_EXT: return jsonify(error="photo must be jpg/png/webp"), 400
        cutoff = fr.iso(fr.now() - fr.timedelta(days=config.DUP_DAYS))     # duplicate detection -> merge as confirmation
        for r in store.active():
            if r["category"] == cat and r["created_at"] >= cutoff and rs.hav(lat, lon, r["lat"], r["lon"]) <= config.DUP_RADIUS_M:
                store.confirm(r["id"]); store.log(r["id"], "confirmed", g.user["email"], "duplicate merged")
                return jsonify(duplicate_of=r["id"], message="Merged with an existing nearby report")
        cloud_id = None
        if file and file.filename:
            if config.PHOTO_STORAGE == "cloudinary":
                cloud_id = "waysafe/" + uuid.uuid4().hex
                try:
                    result = cloudinary.uploader.upload(file.stream, public_id=cloud_id, resource_type="image", overwrite=False, timeout=15)
                    if result.get("public_id") != cloud_id or not result.get("secure_url", "").startswith("https://res.cloudinary.com/"):
                        raise ValueError("Invalid Cloudinary upload response")
                    photo = "cloudinary:" + json.dumps({"id": cloud_id, "url": result["secure_url"]})
                except (cloudinary.exceptions.Error, ValueError, OSError):
                    app.logger.exception("Cloudinary upload failed; attempting cleanup for %s", cloud_id)
                    try:
                        result = cloudinary.uploader.destroy(cloud_id, resource_type="image", timeout=10)
                        if result.get("result") not in ("ok", "not found"): raise RuntimeError("Cloudinary cleanup failed")
                    except (cloudinary.exceptions.Error, RuntimeError, OSError):
                        app.logger.exception("Cloudinary cleanup failed for %s; manual cleanup may be required", cloud_id)
                    return jsonify(error="photo upload failed"), 502
            else:
                photo = uuid.uuid4().hex + "." + ext; file.save(os.path.join(config.UPLOAD_DIR, photo))
        saved = False
        try:
            rid = store.add_report(cat, sev, str(f.get("description", ""))[:500], lat, lon, photo, g.user["id"])
            saved = True
        finally:
            if photo and not saved:
                if cloud_id:
                    try:
                        referenced = store.q("SELECT id FROM reports WHERE photo=?", (photo,))
                    except (sqlite3.Error, psycopg.Error):
                        app.logger.exception("Could not check whether %s is referenced; keeping asset for manual review", cloud_id)
                    else:
                        if not referenced:
                            try:
                                result = cloudinary.uploader.destroy(cloud_id, resource_type="image", timeout=10)
                                if result.get("result") not in ("ok", "not found"): raise RuntimeError("Cloudinary cleanup failed")
                            except (cloudinary.exceptions.Error, RuntimeError, OSError):
                                app.logger.exception("Cloudinary cleanup failed for %s; manual cleanup may be required", cloud_id)
                else:
                    os.remove(os.path.join(config.UPLOAD_DIR, photo))
        store.log(rid, "created", g.user["email"])
        return jsonify(id=rid, status="pending", affected=affected(rid)), 201
    @app.get("/api/nearby")
    def nearby():
        try: lat, lon, rad = float(request.args["lat"]), float(request.args["lon"]), float(request.args.get("radius", 300))
        except (KeyError, ValueError): return jsonify(error="lat, lon required"), 400
        if not all(math.isfinite(x) for x in (lat, lon, rad)) or not (-90 <= lat <= 90 and -180 <= lon <= 180) or rad <= 0:
            return jsonify(error="invalid location or radius"), 400
        return jsonify([dict(rep(r), distance_m=round(rs.hav(lat, lon, r["lat"], r["lon"]))) for r in store.reports()
                        if r["status"] == "verified" and fr.effective_status(r) == "verified" and rs.hav(lat, lon, r["lat"], r["lon"]) <= rad])
    @app.post("/api/classify")
    @need()
    def classify():
        image = request.files.get("photo")
        if not image or not image.filename:
            return jsonify(error="photo required"), 400
        ext = image.filename.rsplit(".", 1)[-1].lower() if "." in image.filename else ""
        mime_type = {
            "jpg": "image/jpeg",
            "jpeg": "image/jpeg",
            "png": "image/png",
            "webp": "image/webp",
        }.get(ext)
        if not mime_type:
            return jsonify(error="photo must be jpg/png/webp"), 400
        image_bytes = image.read()
        if not image_bytes:
            return jsonify(error="photo is empty"), 400
        image_signatures = {
            "image/jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
            "image/png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
            "image/webp": lambda data: len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP",
        }
        if not image_signatures[mime_type](image_bytes):
            return jsonify(error="photo content does not match its file type"), 400
        if not config.GEMINI_API_KEY.strip():
            return jsonify(error="Gemini API key is not configured"), 503
        try:
            suggestion = classify_road_hazard(
                image_bytes, mime_type, config.GEMINI_API_KEY.strip(), config.GEMINI_MODEL
            )
        except GeminiClassificationError as error:
            app.logger.warning("Gemini classification failed: %s", error)
            return jsonify(error="Image classification service unavailable"), 502
        return jsonify(
            suggestion=suggestion,
            mode="gemini-vision",
            confirmation_required=True,
        )

    # ---- admin ----
    @app.get("/api/admin/analytics")
    @need("admin")
    def analytics():
        rows, bc, bs = store.all_reports(), {}, {}
        for r in rows: bc[r["category"]] = bc.get(r["category"], 0) + 1; s = fr.effective_status(r); bs[s] = bs.get(s, 0) + 1
        return jsonify(by_category=bc, by_status=bs, recurring=rc.group(rows), unresolved=[rep(r) for r in rows if fr.effective_status(r) in ("pending", "verified", "needs_recheck")])
    @app.post("/api/admin/reports/<int:rid>/status")
    @need("admin")
    def set_status(rid):
        j = request.get_json(force=True, silent=True) or {}; s, r = j.get("status"), store.report(rid)
        if s not in ("verified", "rejected", "resolved", "pending"): return jsonify(error="bad status"), 400
        if not r: return jsonify(error="not found"), 404
        store.set_status(rid, s, fr.valid_until(r["category"]) if s == "verified" else r["valid_until"],
                         g.user["email"], str(j.get("note", ""))[:200])   # re-verification renews validity
        return jsonify(id=rid, status=s, affected=affected(rid, j.get("profile", "ped")))
    @app.post("/api/admin/recalculate")
    @need("admin")
    def recalc():
        rp = store.active(); p = (request.get_json(silent=True) or {}).get("profile", "ped")
        return jsonify(routes=[route_out(r, p, rp) for r in area["routes"]], stops=[stop_out(s, p, rp) for s in area["stops"]])

    @app.get("/uploads/<path:n>")
    def uploads(n): return send_from_directory(config.UPLOAD_DIR, n)
    @app.get("/")
    def index(): return app.send_static_file("index.html")
    return app

if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=os.environ.get("WAYSAFE_DEBUG") == "1")
