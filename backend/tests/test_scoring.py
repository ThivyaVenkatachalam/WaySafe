import io, os, sqlite3, sys, tempfile, unittest
from contextlib import closing
from types import SimpleNamespace
from unittest.mock import patch
import cloudinary.uploader
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app import create_app
from data.store import Store
from gemini_classifier import GeminiClassificationError
from scoring import freshness as fr

class T(unittest.TestCase):
    def setUp(self):
        self.f = tempfile.NamedTemporaryFile(suffix=".db", delete=False); self.f.close()
        self.c = create_app(self.f.name, seed=True).test_client()
        self.u = self.hdr("/api/register", "a@b.co", "password1"); self.a = self.hdr("/api/login", "admin@waysafe.local", "ChangeMe!2027")
    def tearDown(self): os.unlink(self.f.name)
    def hdr(self, p, e, pw): return {"Authorization": "Bearer " + self.c.post(p, json={"email": e, "password": pw}).get_json()["token"]}
    def routes(self, profile="ped"): return {r["id"]: r for r in self.c.get(f"/api/routes?profile={profile}").get_json()}
    def test_auth_required(self):
        self.assertEqual(self.c.post("/api/reports", json={}).status_code, 401)
        self.assertEqual(self.c.post("/api/admin/reports/1/status", json={"status": "verified"}, headers=self.u).status_code, 403)
    def test_missing_data_flagged_not_good(self):
        a = self.c.post("/api/assess", json={"coords": [[12.9, 80.1], [12.9, 80.11]]}).get_json()
        self.assertEqual(a["data_confidence"], "low"); self.assertEqual(len(a["data_flags"]["missing"]), 3)
    def test_assess_rejects_nonfinite_or_out_of_range_coordinates(self):
        for coords in ([[12.9, 80.1], [91, 80]], [[12.9, 80.1], ["nan", 80]]):
            with self.subTest(coords=coords):
                self.assertEqual(self.c.post("/api/assess", json={"coords": coords}).status_code, 400)
    def test_stale_baseline_flagged(self):
        stops = {s["id"]: s for s in self.c.get("/api/area").get_json()["stops"]}
        self.assertTrue(stops["st6"]["data_flags"]["outdated"]); self.assertEqual(stops["st6"]["data_flags"]["missing"], ["crossing"])
    def test_expired_temporary_report_needs_recheck(self):
        self.assertTrue(any(r["needs_recheck"] for r in self.routes().values()))
        self.assertTrue(fr.effective_status({"status": "verified", "valid_until": "2000-01-01T00:00:00+00:00"}) == "needs_recheck")
    def test_verify_rescores_and_reports_affected(self):
        before = self.routes()["r2"]["score"]
        rid = next(r["id"] for r in self.c.get("/api/reports").get_json() if r["category"] == "damaged_footpath")
        j = self.c.post(f"/api/admin/reports/{rid}/status", json={"status": "verified"}, headers=self.a).get_json()
        self.assertIn("r2", [x["id"] for x in j["affected"]["routes"]]); self.assertLess(self.routes()["r2"]["score"], before)
        self.assertGreaterEqual(len(self.c.get(f"/api/reports/{rid}/history").get_json()), 2)
    def test_status_update_rolls_back_if_audit_entry_fails(self):
        report = next(r for r in self.c.get("/api/reports").get_json() if r["status"] == "pending")
        before = self.c.get(f"/api/reports/{report['id']}/history").get_json()
        with closing(sqlite3.connect(self.f.name)) as db:
            db.execute("""CREATE TRIGGER fail_verification BEFORE INSERT ON history
                          WHEN NEW.action = 'verified'
                          BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END""")
            db.commit()
        result = self.c.post(f"/api/admin/reports/{report['id']}/status",
                             json={"status": "verified"}, headers=self.a)
        self.assertEqual(result.status_code, 500)
        after = next(r for r in self.c.get("/api/reports").get_json() if r["id"] == report["id"])
        self.assertEqual(after["status"], "pending")
        self.assertEqual(self.c.get(f"/api/reports/{report['id']}/history").get_json(), before)
    def test_duplicate_merge_and_validation(self):
        d = dict(category="pothole", severity=4, lat=13.5, lon=80.5, description="x")
        r = self.c.post("/api/reports", json=d, headers=self.u); self.assertEqual(r.status_code, 201)
        self.assertEqual(self.c.post("/api/reports", json=dict(d, lat=13.50005), headers=self.u).get_json()["duplicate_of"], r.get_json()["id"])
        self.assertEqual(self.c.post("/api/reports", json=dict(d, category="nope"), headers=self.u).status_code, 400)
    def test_duplicate_photo_is_not_saved(self):
        data = {"category": "pothole", "severity": "4", "lat": "13.5", "lon": "80.5"}
        with tempfile.TemporaryDirectory() as uploads, patch("app.config.UPLOAD_DIR", uploads):
            first = self.c.post("/api/reports", data={**data, "photo": (io.BytesIO(b"first"), "road.jpg")}, headers=self.u)
            self.assertEqual(first.status_code, 201)
            self.assertEqual(len(os.listdir(uploads)), 1)
            duplicate = self.c.post("/api/reports", data={**data, "photo": (io.BytesIO(b"second"), "road.jpg")}, headers=self.u)
            self.assertEqual(duplicate.get_json()["duplicate_of"], first.get_json()["id"])
            self.assertEqual(len(os.listdir(uploads)), 1)
    def test_report_database_failure_removes_saved_photo(self):
        data = {"category": "pothole", "severity": "4", "lat": "13.5", "lon": "80.5",
                "photo": (io.BytesIO(b"photo"), "road.jpg")}
        with tempfile.TemporaryDirectory() as uploads, patch("app.config.UPLOAD_DIR", uploads), \
             patch("data.store.Store.add_report", side_effect=sqlite3.OperationalError("database unavailable")):
            response = self.c.post("/api/reports", data=data, headers=self.u)
            self.assertEqual(response.status_code, 500)
            self.assertEqual(os.listdir(uploads), [])
    def test_cloudinary_upload_and_existing_local_photos(self):
        settings = SimpleNamespace(cloud_name="test", api_key="test", api_secret="test")
        def upload(_file, **kwargs):
            return {"public_id": kwargs["public_id"], "secure_url": "https://res.cloudinary.com/test/image/upload/example.jpg"}
        with patch("app.config.PHOTO_STORAGE", "cloudinary"), patch("cloudinary.config", return_value=settings), \
             patch("cloudinary.uploader.upload", side_effect=upload) as remote:
            client = create_app(self.f.name, seed=False).test_client()
            self.assertEqual(client.get("/api/photo-storage").get_json()["provider"], "cloudinary")
            data = {"category": "pothole", "severity": "4", "lat": "13.5", "lon": "80.5",
                    "photo": (io.BytesIO(b"photo"), "road.jpg")}
            result = client.post("/api/reports", data=data, headers=self.u)
            self.assertEqual(result.status_code, 201)
            report = next(r for r in client.get("/api/reports").get_json() if r["id"] == result.get_json()["id"])
            self.assertEqual(report["photo"], "https://res.cloudinary.com/test/image/upload/example.jpg")
            remote.assert_called_once()
            with closing(sqlite3.connect(self.f.name)) as db:
                db.execute("UPDATE reports SET photo='existing.jpg' WHERE id=?", (report["id"],))
                db.commit()
            report = next(r for r in client.get("/api/reports").get_json() if r["id"] == report["id"])
            self.assertEqual(report["photo"], "/uploads/existing.jpg")
    def test_cloudinary_cleanup_when_database_write_fails(self):
        settings = SimpleNamespace(cloud_name="test", api_key="test", api_secret="test")
        def upload(_file, **kwargs):
            return {"public_id": kwargs["public_id"], "secure_url": "https://res.cloudinary.com/test/image/upload/example.jpg"}
        with patch("app.config.PHOTO_STORAGE", "cloudinary"), patch("cloudinary.config", return_value=settings), \
             patch("cloudinary.uploader.upload", side_effect=upload) as remote, \
             patch("cloudinary.uploader.destroy", return_value={"result": "ok"}) as destroy, \
             patch("data.store.Store.add_report", side_effect=sqlite3.OperationalError("database unavailable")):
            client = create_app(self.f.name, seed=False).test_client()
            data = {"category": "pothole", "severity": "4", "lat": "13.5", "lon": "80.5",
                    "photo": (io.BytesIO(b"photo"), "road.jpg")}
            self.assertEqual(client.post("/api/reports", data=data, headers=self.u).status_code, 500)
            self.assertEqual(destroy.call_args.args[0], remote.call_args.kwargs["public_id"])
    def test_cloudinary_upload_failure_is_not_saved(self):
        import cloudinary.exceptions
        settings = SimpleNamespace(cloud_name="test", api_key="test", api_secret="test")
        with patch("app.config.PHOTO_STORAGE", "cloudinary"), patch("cloudinary.config", return_value=settings), \
             patch("cloudinary.uploader.upload", side_effect=cloudinary.exceptions.Error("service down")), \
             patch("cloudinary.uploader.destroy", return_value={"result": "not found"}):
            client = create_app(self.f.name, seed=False).test_client()
            data = {"category": "pothole", "severity": "4", "lat": "13.5", "lon": "80.5",
                    "photo": (io.BytesIO(b"photo"), "road.jpg")}
            self.assertEqual(client.post("/api/reports", data=data, headers=self.u).status_code, 502)
            self.assertFalse(any(r["lat"] == 13.5 and r["lon"] == 80.5 for r in client.get("/api/reports").get_json()))
    def test_cloudinary_photo_is_kept_if_database_write_was_committed(self):
        settings = SimpleNamespace(cloud_name="test", api_key="test", api_secret="test")
        original = Store.add_report
        def uncertain_write(store, *args):
            original(store, *args)
            raise sqlite3.OperationalError("response lost after commit")
        def upload(_file, **kwargs):
            return {"public_id": kwargs["public_id"], "secure_url": "https://res.cloudinary.com/test/image/upload/example.jpg"}
        with patch("app.config.PHOTO_STORAGE", "cloudinary"), patch("cloudinary.config", return_value=settings), \
             patch("cloudinary.uploader.upload", side_effect=upload), \
             patch("cloudinary.uploader.destroy") as destroy, \
             patch("data.store.Store.add_report", autospec=True, side_effect=uncertain_write):
            client = create_app(self.f.name, seed=False).test_client()
            data = {"category": "pothole", "severity": "4", "lat": "13.5", "lon": "80.5",
                    "photo": (io.BytesIO(b"photo"), "road.jpg")}
            self.assertEqual(client.post("/api/reports", data=data, headers=self.u).status_code, 500)
            destroy.assert_not_called()
            self.assertTrue(any(r["photo"] == "https://res.cloudinary.com/test/image/upload/example.jpg"
                                for r in client.get("/api/reports").get_json()))
    def test_profiles_differ(self):  # pothole on Main Road hurts riders more than pedestrians
        drop = lambda p: self.routes(p)["r1"]["sub_scores"]["H"]
        self.assertLess(drop("rider"), drop("ped"))
    def test_admin_analytics(self):
        a = self.c.get("/api/admin/analytics", headers=self.a).get_json(); self.assertIn("by_category", a)
        self.assertEqual(self.c.get("/api/admin/analytics", headers=self.u).status_code, 403)
    def test_nearby_includes_only_current_verified_reports_in_radius(self):
        def create(category, lat):
            r = self.c.post("/api/reports", json={
                "category": category, "severity": 3, "lat": lat, "lon": 80.5
            }, headers=self.u)
            self.assertEqual(r.status_code, 201)
            return r.get_json()["id"]
        current = create("pothole", 13.5)
        pending = create("construction", 13.5)
        expired = create("waterlogging", 13.5)
        far = create("streetlight", 13.51)
        for rid in (current, expired, far):
            self.assertEqual(self.c.post(f"/api/admin/reports/{rid}/status",
                json={"status": "verified"}, headers=self.a).status_code, 200)
        with closing(sqlite3.connect(self.f.name)) as db:
            db.execute("UPDATE reports SET valid_until=? WHERE id=?", ("2000-01-01T00:00:00+00:00", expired))
            db.commit()
        reports = self.c.get("/api/nearby?lat=13.5&lon=80.5&radius=300").get_json()
        self.assertEqual([r["id"] for r in reports], [current])
        self.assertEqual(reports[0]["distance_m"], 0)
    def test_nearby_rejects_invalid_coordinates_and_radius(self):
        for query in ("lat=nan&lon=80", "lat=91&lon=80", "lat=13&lon=181",
                      "lat=13&lon=80&radius=0", "lat=13&lon=80&radius=inf"):
            with self.subTest(query=query):
                self.assertEqual(self.c.get("/api/nearby?" + query).status_code, 400)
    def test_classify_requires_login_and_valid_photo(self):
        self.assertEqual(self.c.post("/api/classify").status_code, 401)
        self.assertEqual(self.c.post("/api/classify", headers=self.u).status_code, 400)
        r = self.c.post("/api/classify", data={"photo": (io.BytesIO(b"image"), "road.gif")},
                        content_type="multipart/form-data", headers=self.u)
        self.assertEqual(r.status_code, 400)
        r = self.c.post("/api/classify", data={"photo": (io.BytesIO(b"not an image"), "road.jpg")},
                        content_type="multipart/form-data", headers=self.u)
        self.assertEqual(r.status_code, 400)
    def test_classify_rejects_oversized_photo_with_json_error(self):
        image = b"x" * (5 * 1024 * 1024 + 1)
        r = self.c.post("/api/classify", data={"photo": (io.BytesIO(image), "road.jpg")},
                        content_type="multipart/form-data", headers=self.u)
        self.assertEqual(r.status_code, 413)
        self.assertEqual(r.get_json()["error"], "photo exceeds 5 MB limit")
    def test_classify_requires_server_api_key(self):
        with patch("app.config.GEMINI_API_KEY", ""):
            r = self.c.post("/api/classify", data={"photo": (io.BytesIO(b"\xff\xd8\xffimage"), "road.jpg")},
                            content_type="multipart/form-data", headers=self.u)
        self.assertEqual(r.status_code, 503)
    def test_classify_returns_suggestion_for_user_confirmation(self):
        with patch("app.config.GEMINI_API_KEY", "test-key"), patch("app.config.GEMINI_MODEL", "test-model"), \
             patch("app.classify_road_hazard", return_value="pothole") as classify:
            r = self.c.post("/api/classify", data={"photo": (io.BytesIO(b"\xff\xd8\xffimage"), "road.jpg")},
                            content_type="multipart/form-data", headers=self.u)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json(), {
            "suggestion": "pothole", "mode": "gemini-vision", "confirmation_required": True
        })
        classify.assert_called_once_with(b"\xff\xd8\xffimage", "image/jpeg", "test-key", "test-model")
    def test_classify_reports_provider_failure(self):
        with patch("app.config.GEMINI_API_KEY", "test-key"), \
             patch("app.classify_road_hazard", side_effect=GeminiClassificationError("provider failure")):
            r = self.c.post("/api/classify", data={"photo": (io.BytesIO(b"\xff\xd8\xffimage"), "road.jpg")},
                            content_type="multipart/form-data", headers=self.u)
        self.assertEqual(r.status_code, 502)
if __name__ == "__main__": unittest.main()
