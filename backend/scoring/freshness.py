"""Report age, validity windows, re-verification and missing/outdated-data flags."""
from datetime import datetime, timedelta, timezone
import config
now = lambda: datetime.now(timezone.utc)
iso = lambda d: d.isoformat(timespec="seconds")
def age_days(s): return (now() - datetime.fromisoformat(s)).days
def freshness_factor(age):
    return next(w for lim, w in config.FRESH_TIERS if age <= lim)
def valid_until(category, start=None):
    v = config.CATS[category][1]; return iso((start or now()) + timedelta(days=v)) if v else None
def effective_status(r):
    """pending/verified reports whose validity window has passed need re-verification."""
    if r["status"] in ("verified", "pending") and r.get("valid_until") and r["valid_until"] < iso(now()): return "needs_recheck"
    return r["status"]
def baseline_stale(seg):
    d = seg.get("last_surveyed"); return not d or (now() - datetime.fromisoformat(d + "T00:00:00+00:00")).days > config.BASELINE_STALE_DAYS
