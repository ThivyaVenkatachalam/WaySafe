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

## Gemini photo suggestions
Set `GEMINI_API_KEY` in the backend process environment before starting Flask. In PowerShell, for example:
```
$env:GEMINI_API_KEY = 'your-Gemini-API-key'
python app.py
```
The optional `GEMINI_MODEL` setting defaults to `gemini-3.1-flash-lite`. Model availability depends on the Google account and service; if classification fails, manual reporting remains available. Keep the API key on the server; do not put it in frontend code, commit it, or share it in chat. When a user chooses a photo, WAYSAFE sends its image bytes to Google's Gemini API for a category suggestion. Interaction storage is disabled for these requests (`store=false`), but Google still processes the image under the applicable Gemini API terms. Suggestions are fallible and must be reviewed and confirmed by the user. If no API key is configured, manual reporting remains available and image suggestions are disabled.

## Optional PostgreSQL and Cloudinary
By default, WAYSAFE continues to use the existing SQLite database and local photos. These options require separately provisioned services. PostgreSQL and migration were tested with synthetic data on an isolated PostgreSQL 17 instance; live Cloudinary access still requires verification with a test account.

- Set `WAYSAFE_DATABASE_URL` in the backend process to a PostgreSQL connection URL. Use a dedicated database and require TLS for remote connections. At startup WAYSAFE creates its tables and admin user and seeds sample reports if there are no reports. An unavailable or invalid database stops startup; it does not fall back to SQLite. Existing SQLite data is not copied or deleted automatically.
- To store **new** report photos in Cloudinary, configure `CLOUDINARY_URL` using the connection details from your Cloudinary account, then set `WAYSAFE_PHOTO_STORAGE=cloudinary` before starting the backend. The backend checks that credentials exist; upload failures are reported without a local fallback. Submitted photos are publicly accessible via Cloudinary, and the report form discloses this before photo selection. Never put credentials in the frontend or commit them. Existing local photos remain on disk and are served locally; they are not uploaded or migrated. If the database server or deployment changes, keep the old upload directory available if you need those photos.
- If an upload or database write fails, WAYSAFE attempts to remove the newly uploaded cloud image unless it is referenced by a report or the database cannot be checked. If cleanup fails or the database cannot be checked, review the named Cloudinary asset in backend logs before any manual removal. Switching storage providers does not delete existing assets.
- These are prototype integrations, not a production deployment guide. Live service connectivity, backups, migration, access controls and deployment security still need validation for your deployment.

For a Cloudinary test account on Windows, copy its `CLOUDINARY_URL` value from the Cloudinary console and add it as a **user** environment variable named `CLOUDINARY_URL` in Windows Environment Variables. Paste only the URL, not the `CLOUDINARY_URL=` prefix. Keep it private; do not send it in chat. Restart the backend terminal to pick up the variable, and set `WAYSAFE_PHOTO_STORAGE=cloudinary` only when ready to test. Use a synthetic image: submitted Cloudinary photos are public.

### Optional SQLite migration
Migration copies users (including password hashes), reports and history to the configured PostgreSQL server. **Do not run it without permission to send that data to that server.** Stop all WAYSAFE backend processes and back up the SQLite database and uploads first. Use a new, empty PostgreSQL database/schema: do not start WAYSAFE against it before migration. The migration refuses targets containing any WAYSAFE table, never deletes or changes source data, and writes the destination in one transaction. If the connection fails during commit, inspect the target before retrying.

In the backend directory, with `WAYSAFE_DATABASE_URL` privately set to the intended destination:
```
.\venv\Scripts\python.exe .\migrate_to_postgres.py --source "path\to\backed-up.db" --confirm-copy
```
Verify counts, login, reports and history before switching the backend. IDs and local photo references are preserved, but **photos are not copied**; retain the existing uploads directory on the backend host. Do not write to the old and new databases simultaneously. If verification fails, keep using the original SQLite database and investigate before retrying with a fresh target.

The optional PostgreSQL integration tests use `WAYSAFE_TEST_DATABASE_URL` to create and drop uniquely named test schemas; point it only at a dedicated test database, never production.

## Demo steps (2 minutes)
1. Pedestrian view → Routes: compare *Via Main Road* vs *Via Library Lane*; read the factor breakdown and flags. Switch to **Two-wheeler rider**: scores change (potholes weigh more).
2. Log in as a user → *Report a problem*: pick a spot on the map, add a photo, submit → appears as **pending**.
3. Log in as admin → Admin view: **verify** it. The panel lists the routes/stops recalculated; go back and see the changed score and reason.
4. Show the expired *waterlogging* report: flagged "needs re-verification" and excluded from scoring until re-verified.
5. Admin charts and recurring locations; Emergency tab (call buttons, share location, hospitals — it never claims services were contacted).

## Notes and limits
- Scores are transparent prototype comparisons (S = 0.30F + 0.25L + 0.25C + 0.20H for pedestrians; rider weights in `backend/config.py`), not certified safety ratings. Missing/outdated data is flagged, never treated as good.
- The dashboard score and confidence refer to the named route (the selected route, or the first route by default), not to overall area safety. Route comparisons are grouped by start and destination in the detailed view.
- Bus-stop search filters the stops in the sample area. Select “Routes to this stop” and tap a start point on the map to compare live routes. Place/address search sends the entered text to komoot's public Photon service; its OpenStreetMap results can be selected as either endpoint. Check results on the map, and expect incomplete data or service limits.
- Live route comparison sends the selected points to the public OpenStreetMap routing service; availability and alternatives depend on that service. Routes can start or end away from the selected points, so check the map. Two-wheeler routing currently uses a bicycle profile, not a motorcycle profile, and may be unsuitable or illegal for motor vehicles. Live scores lack baseline survey data and must not be treated as safety guarantees.
- Uploaded report photos use local storage by default under `backend/uploads` and are excluded from Git. Photos are public. A duplicate report adds a confirmation to the existing report; its newly uploaded photo is not retained. If the submission connection fails, check report history before retrying.
- Admin status changes and their history entries are saved together. If the response is uncertain, refresh and check the report history before retrying; refreshed route and stop scores can still fail to load independently.
- Nearby alerts are opt-in under Emergency and display current verified reports within 300 m across app screens. They check on location updates and about once per minute while the app is open; browser/device restrictions can pause them, and browser notifications require permission. Sample reports are labeled. No results do not guarantee safety.
- The Emergency hospital search sends the user's location to the public Overpass API at `overpass.openstreetmap.fr` and shows up to eight OpenStreetMap hospitals within 5 km, ordered by approximate straight-line distance. Map entries may be incomplete, closed, or unsuitable for emergencies; verify availability before relying on them. The app does not contact emergency services automatically.
- `/api/classify` uses Gemini image analysis to suggest a hazard category. It is not a certified detector; users must confirm the suggestion, and manual category selection remains available. Changing the photo or category discards any earlier suggestion; a request already sent to Google may still be processed.
- Languages: `frontend/src/i18n.js` (11 Indian languages + English; untranslated keys fall back to English; have native speakers review).
- Production path: validate cloud integrations and migration, add appropriate access controls, self-host routing, and use HTTPS.
