# WAYSAFE — Community-Verified Road Hazard Intelligence
Pedestrian + two-wheeler route assessment, bus-stop accessibility and time-aware road-condition memory.
**All map data, reports and scores in this repo are SAMPLE data for a small test area (around IIT Madras). Do not present them as live public information.**

## Run
```
# 1) backend  (needs Python 3.10+)
cd backend && pip install -r requirements.txt
export WAYSAFE_ADMIN_PASSWORD='choose-a-strong-one' WAYSAFE_SECRET='long-random-string'   # Windows: set ...
python app.py                       # API on http://127.0.0.1:5000
python -m unittest discover -s tests

# 2) frontend (Node 18+), second terminal
cd frontend && npm install && npm run dev      # http://localhost:5173 (proxies /api to Flask)
# single-server mode: npm run build, then Flask serves frontend/dist at :5000
```
Admin login: `admin@waysafe.local` + your `WAYSAFE_ADMIN_PASSWORD` (default `ChangeMe!2027` — change it). Internet is needed for map tiles, live OSM routes and hospital lookup.

## Demo steps (2 minutes)
1. Pedestrian view → Routes: compare *Via Main Road* vs *Via Library Lane*; read the factor breakdown and flags. Switch to **Two-wheeler rider**: scores change (potholes weigh more).
2. Log in as a user → *Report a problem*: pick a spot on the map, add a photo, submit → appears as **pending**.
3. Log in as admin → Admin view: **verify** it. The panel lists the routes/stops recalculated; go back and see the changed score and reason.
4. Show the expired *waterlogging* report: flagged "needs re-verification" and excluded from scoring until re-verified.
5. Admin charts and recurring locations; Emergency tab (call buttons, share location, hospitals — it never claims services were contacted).

## Notes and limits
- Scores are transparent prototype comparisons (S = 0.30F + 0.25L + 0.25C + 0.20H for pedestrians; rider weights in `backend/config.py`), not certified safety ratings. Missing/outdated data is flagged, never treated as good.
- `/api/classify` is a rule-based **placeholder**; plug a pretrained road-damage model in there. Output is only a suggestion.
- Languages: `frontend/src/i18n.js` (11 Indian languages + English; untranslated keys fall back to English; have native speakers review).
- Production path: PostgreSQL/PostGIS behind `data/store.py`, Cloudinary/S3 for photos, self-hosted routing, HTTPS.
