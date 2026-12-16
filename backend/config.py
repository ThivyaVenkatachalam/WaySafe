"""Scoring weights, staleness/validity thresholds and upload settings."""
import os
BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("WAYSAFE_DB", os.path.join(BASE, "data", "waysafe.db"))
DATABASE_URL = os.environ.get("WAYSAFE_DATABASE_URL", "")
PHOTO_STORAGE = os.environ.get("WAYSAFE_PHOTO_STORAGE", "local")
UPLOAD_DIR = os.path.join(BASE, "uploads"); ALLOWED_EXT = {"jpg", "jpeg", "png", "webp"}; MAX_UPLOAD_BYTES = 5 * 1024 * 1024
SECRET = os.environ.get("WAYSAFE_SECRET", "dev-only-change-me")
ADMIN_EMAIL = "admin@waysafe.local"; ADMIN_PASSWORD = os.environ.get("WAYSAFE_ADMIN_PASSWORD", "ChangeMe!2027")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.1-flash-lite")
# category: (base penalty, validity days or None, factor group F/L/C/H, per-profile multiplier)
CATS = {
 "damaged_footpath": (18, None, "F", {"ped": 1.6, "rider": .3}), "missing_footpath": (20, None, "F", {"ped": 1.6, "rider": .2}),
 "streetlight": (14, None, "L", {"ped": 1.3, "rider": 1.1}), "unsafe_crossing": (18, None, "C", {"ped": 1.5, "rider": .8}),
 "construction": (12, 30, "H", {"ped": 1.0, "rider": 1.0}), "waterlogging": (14, 14, "H", {"ped": .8, "rider": 1.5}),
 "pothole": (16, None, "H", {"ped": .4, "rider": 2.0}), "no_shoulder": (14, None, "H", {"ped": .8, "rider": 1.8}),
 "speed_breaker": (8, None, "H", {"ped": .2, "rider": 1.4}), "other": (8, None, "H", {"ped": 1.0, "rider": 1.0})}
# S = wF*F + wL*L + wC*C + wH*H  (pedestrian = original 0.30/0.25/0.25/0.20; initial assumptions, not validated)
WEIGHTS = {"ped": {"F": .30, "L": .25, "C": .25, "H": .20}, "rider": {"F": .10, "L": .25, "C": .15, "H": .50}}
CORRIDOR_M, AREA_M, STOP_RADIUS_M = 40, 300, 100
DUP_RADIUS_M, DUP_DAYS = 30, 14
FRESH_TIERS = [(30, 1.0), (90, .75), (10 ** 9, .5)]   # (max age days, weight)
BASELINE_STALE_DAYS = 365                              # segment survey older than this is flagged outdated
LABELS = [(75, "better"), (55, "caution"), (0, "poor")]
