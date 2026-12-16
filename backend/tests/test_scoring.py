import os, sys, tempfile, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app import create_app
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
    def test_duplicate_merge_and_validation(self):
        d = dict(category="pothole", severity=4, lat=13.5, lon=80.5, description="x")
        r = self.c.post("/api/reports", json=d, headers=self.u); self.assertEqual(r.status_code, 201)
        self.assertEqual(self.c.post("/api/reports", json=dict(d, lat=13.50005), headers=self.u).get_json()["duplicate_of"], r.get_json()["id"])
        self.assertEqual(self.c.post("/api/reports", json=dict(d, category="nope"), headers=self.u).status_code, 400)
    def test_profiles_differ(self):  # pothole on Main Road hurts riders more than pedestrians
        drop = lambda p: self.routes(p)["r1"]["sub_scores"]["H"]
        self.assertLess(drop("rider"), drop("ped"))
    def test_admin_analytics(self):
        a = self.c.get("/api/admin/analytics", headers=self.a).get_json(); self.assertIn("by_category", a)
        self.assertEqual(self.c.get("/api/admin/analytics", headers=self.u).status_code, 403)
if __name__ == "__main__": unittest.main()
