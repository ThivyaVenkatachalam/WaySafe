"""Recurring-issue grouping and 'which routes/stops does this report affect'."""
import config
from scoring import route_scorer as rs
def group(reports):
    g = {}
    for r in reports:
        if r["status"] != "rejected": g.setdefault((round(r["lat"], 3), round(r["lon"], 3), r["category"]), []).append(r["id"])
    return [{"lat": k[0], "lon": k[1], "category": k[2], "count": len(v), "ids": v} for k, v in g.items() if len(v) >= 2]
def affected(area, segs, report):
    """ids of prepared routes / stops whose corridor contains the report"""
    ll = (report["lat"], report["lon"])
    routes = [r["id"] for r in area["routes"] if rs.poly_dist(*ll, rs.route_geometry(segs, r)) <= config.CORRIDOR_M]
    stops = [s["id"] for s in area["stops"] if rs.hav(*ll, s["lat"], s["lon"]) <= config.STOP_RADIUS_M]
    return {"routes": routes, "stops": stops}
