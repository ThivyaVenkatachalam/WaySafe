"""Weighted route / bus-stop scoring with factor breakdown. Missing or stale data is flagged, never treated as good."""
import math
import config
from scoring import freshness as fr

def hav(a, b, c, d):
    p = math.pi / 180; x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742000 * math.asin(math.sqrt(x))
def seg_dist(lat, lon, a, b):
    k, m = math.cos(lat * math.pi / 180), 111320.0
    px, py, bx, by = (lon - a[1]) * k * m, (lat - a[0]) * m, (b[1] - a[1]) * k * m, (b[0] - a[0]) * m
    L = bx * bx + by * by; t = 0 if L == 0 else max(0, min(1, (px * bx + py * by) / L))
    return math.hypot(px - t * bx, py - t * by)
def poly_dist(lat, lon, pts): return min((seg_dist(lat, lon, pts[i], pts[i + 1]) for i in range(len(pts) - 1)), default=1e9)
def length_m(pts): return sum(hav(*pts[i], *pts[i + 1]) for i in range(len(pts) - 1))
def route_geometry(segs, route):
    pts = []
    for sid in route["segments"]:
        for p in segs[sid]["pts"]:
            if not pts or pts[-1] != tuple(p): pts.append(tuple(p))
    return pts

def baseline(segments):
    """length-weighted footpath/lighting/crossing baseline; unknown -> neutral 50 + 'missing' flag"""
    vals, miss = {}, []
    for k in ("footpath", "lighting", "crossing"):
        num = den = 0
        for s in segments or []:
            v = s.get("attrs", {}).get(k)
            if v is not None: w = max(length_m(s["pts"]), 1); num += v * w; den += w
        if den: vals[k] = num / den
        else: vals[k] = 50.0; miss.append(k)
    return vals, {"missing": miss, "outdated": any(fr.baseline_stale(s) for s in segments or [])}

def score(pts, reports, profile="ped", segments=None, corridor=config.CORRIDOR_M):
    profile = profile if profile in config.WEIGHTS else "ped"
    bv, flags = baseline(segments)
    base = {"F": bv["footpath"], "L": bv["lighting"], "C": bv["crossing"], "H": 100.0}
    pen = dict.fromkeys(base, 0.0); why, recheck, nearby = [], [], 0
    for r in reports:
        if r["status"] not in ("verified", "pending"): continue
        d = poly_dist(r["lat"], r["lon"], pts)
        if d > config.AREA_M: continue
        nearby += 1
        if d > corridor: continue
        st = fr.effective_status(r)
        if st == "needs_recheck": recheck.append(r["id"]); continue
        b, _, grp, mult = config.CATS[r["category"]]; age = fr.age_days(r["created_at"])
        p = b * (r["severity"] / 3) * mult[profile] * (1.0 if st == "verified" else .5) * fr.freshness_factor(age) * min(1.5, 1 + .15 * (r["confirmations"] - 1))
        pen[grp] += p
        why.append({"id": r["id"], "category": r["category"], "status": st, "severity": r["severity"], "distance_m": round(d), "penalty": round(p, 1), "age_days": age})
    sub = {k: round(max(0, base[k] - pen[k]), 1) for k in base}
    w = config.WEIGHTS[profile]; sc = round(sum(w[k] * sub[k] for k in w), 1)
    pts_ = (not flags["missing"]) + (not flags["outdated"] and segments is not None) + (nearby > 0)
    return dict(score=sc, label=next(l for m, l in config.LABELS if sc >= m), length_m=round(length_m(pts)), sub_scores=sub,
                baseline={k: round(v) for k, v in base.items()}, data_flags=flags, data_confidence=["low", "low", "medium", "high"][pts_],
                reports_in_area=nearby, reasons=sorted(why, key=lambda x: -x["penalty"]), needs_recheck=recheck, profile=profile,
                note="Prototype comparison score, not a certified safety rating. Low confidence = missing data, not safety.")
