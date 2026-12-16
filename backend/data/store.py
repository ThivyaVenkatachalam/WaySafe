"""Data access layer (SQLite). Swap this class for PostgreSQL/Firestore without touching routes or scoring."""
import json, os, sqlite3
from datetime import timedelta
from werkzeug.security import generate_password_hash
import config
from scoring import freshness as fr
D = os.path.dirname(os.path.abspath(__file__))

class Store:
    def __init__(self, path, seed=True):
        self.path = path; os.makedirs(os.path.dirname(path), exist_ok=True)
        self.area = json.load(open(os.path.join(D, "sample_area.json"), encoding="utf-8"))
        c = sqlite3.connect(path)
        c.executescript("""CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, pw TEXT, role TEXT DEFAULT 'user');
        CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, category TEXT, severity INTEGER, description TEXT, lat REAL, lon REAL, photo TEXT,
          status TEXT DEFAULT 'pending', created_at TEXT, updated_at TEXT, valid_until TEXT, user_id INTEGER, confirmations INTEGER DEFAULT 1, is_sample INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, report_id INTEGER, ts TEXT, action TEXT, actor TEXT, note TEXT);""")
        if not c.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
            c.execute("INSERT INTO users(email,pw,role) VALUES(?,?,'admin')", (config.ADMIN_EMAIL, generate_password_hash(config.ADMIN_PASSWORD)))
        if seed and not c.execute("SELECT 1 FROM reports").fetchone():
            for r in json.load(open(os.path.join(D, "initial_reports.json"), encoding="utf-8")):
                t = fr.now() - timedelta(days=r["age_days"])
                cur = c.execute("INSERT INTO reports(category,severity,description,lat,lon,status,created_at,updated_at,valid_until,confirmations,is_sample) VALUES(?,?,?,?,?,?,?,?,?,?,1)",
                    (r["category"], r["severity"], r["description"], r["lat"], r["lon"], r["status"], fr.iso(t), fr.iso(t), fr.valid_until(r["category"], t), r["confirmations"]))
                for d, a, who in r["history"]:
                    c.execute("INSERT INTO history(report_id,ts,action,actor) VALUES(?,?,?,?)", (cur.lastrowid, fr.iso(fr.now() - timedelta(days=d)), a, who))
        c.commit(); c.close()
    def q(self, sql, a=()):
        c = sqlite3.connect(self.path); c.row_factory = sqlite3.Row
        try: return [dict(r) for r in c.execute(sql, a)]
        finally: c.close()
    def x(self, sql, a=()):
        c = sqlite3.connect(self.path)
        try: cur = c.execute(sql, a); c.commit(); return cur.lastrowid
        finally: c.close()
    def user(self, email): r = self.q("SELECT * FROM users WHERE email=?", (email,)); return r[0] if r else None
    def add_user(self, email, pw): return self.x("INSERT INTO users(email,pw) VALUES(?,?)", (email, pw))
    def reports(self): return self.q("SELECT * FROM reports WHERE status!='rejected' ORDER BY created_at DESC")
    def all_reports(self): return self.q("SELECT * FROM reports")
    def active(self): return self.q("SELECT * FROM reports WHERE status IN('verified','pending')")
    def report(self, rid): r = self.q("SELECT * FROM reports WHERE id=?", (rid,)); return r[0] if r else None
    def add_report(self, cat, sev, desc, lat, lon, photo, uid):
        t = fr.now(); rid = self.x("INSERT INTO reports(category,severity,description,lat,lon,photo,created_at,updated_at,valid_until,user_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
                                   (cat, sev, desc, lat, lon, photo, fr.iso(t), fr.iso(t), fr.valid_until(cat, t), uid)); return rid
    def confirm(self, rid): self.x("UPDATE reports SET confirmations=confirmations+1, updated_at=? WHERE id=?", (fr.iso(fr.now()), rid))
    def set_status(self, rid, status, vu, actor, note=""):
        c = sqlite3.connect(self.path)
        try:
            with c:
                ts = fr.iso(fr.now())
                c.execute("UPDATE reports SET status=?, updated_at=?, valid_until=? WHERE id=?", (status, ts, vu, rid))
                c.execute("INSERT INTO history(report_id,ts,action,actor,note) VALUES(?,?,?,?,?)", (rid, ts, status, actor, note))
        finally: c.close()
    def log(self, rid, action, actor, note=""): self.x("INSERT INTO history(report_id,ts,action,actor,note) VALUES(?,?,?,?,?)", (rid, fr.iso(fr.now()), action, actor, note))
    def history(self, rid): return self.q("SELECT ts,action,actor,note FROM history WHERE report_id=? ORDER BY ts,id", (rid,))
