# Nearby Services Platform

A full-stack geo app for finding hospitals, ATMs, shops and any other service near a point on a map, with an admin panel to manage them. Built for the Rotten Grapes Senior Full-Stack Developer assignment.

- **Backend:** Django 5.1, Django REST Framework, GeoDjango, PostgreSQL 16 + PostGIS 3.4, Redis, Celery
- **Frontend:** Next.js 15 (App Router), React 19, Tailwind CSS v4, Leaflet, TanStack Query, Zustand
- **Demo data:** 1,500 services across Pune and Nashik

---

## Quick start

### Option A — Docker for everything except the frontend (recommended on Windows)

GeoDjango needs the GDAL/GEOS/PROJ libraries, which are awkward to install natively on Windows. Docker avoids that.

Prerequisites: Docker Desktop, Node.js 20+.

```bash
# 1. API, database, cache and worker. The first start migrates, seeds 1,500 services
#    and creates the dev admin user (admin / admin12345).
docker compose --profile full up -d --build

# 2. Frontend
cd frontend
copy .env.example .env.local        # macOS/Linux: cp .env.example .env.local
npm install
npm run dev
```

Open:

| What | URL |
|---|---|
| Map (browse) | http://localhost:3000 |
| API through the app (what the browser uses) | http://localhost:3000/api/v1/health/ |
| Nearby search | http://localhost:3000/nearby |
| Admin panel | http://localhost:3000/admin — `admin` / `admin12345` |
| API docs (Swagger) | http://localhost:8000/api/v1/docs/ |
| OpenAPI file (import into Postman) | `docs/openapi.yaml` |

### Option B — run Django directly (macOS / Linux, or Windows with OSGeo4W)

```bash
docker compose up -d db redis            # or your own PostGIS 16 + Redis 7

cd backend
python -m venv .venv
source .venv/bin/activate                # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp ../.env.example .env                  # IMPORTS_RUN_INLINE=true means no Celery worker is needed
python manage.py migrate
python manage.py seed_services           # --cities pune,nashik --count 1500 --reset
python manage.py createsuperuser
python manage.py runserver
```

On macOS: `brew install gdal geos proj`. On Ubuntu/Debian: `apt install gdal-bin libgdal-dev`.

To run a real Celery worker instead of inline imports, set `IMPORTS_RUN_INLINE=false` and run `celery -A config worker -l info --pool=solo`.

### Tests

| Suite | Command | What it covers |
|---|---|---|
| Backend lint | `cd backend && ruff check . && ruff format --check .` | Style, bugs, Django and security rules |
| Backend tests | `cd backend && pytest --cov=apps` | 45 tests against real PostGIS + Redis (~85% coverage) |
| Frontend checks | `cd frontend && npm run lint && npm run typecheck` | ESLint and TypeScript |
| Frontend unit tests | `cd frontend && npm test` | 24 Vitest tests: distances, coordinate parsing, safe links, API client, retry policy |
| End-to-end | `cd frontend && npx playwright install chromium && npm run test:e2e` | 18 browser tests on desktop and phone: map, filters, nearby sorting, search, service page, admin sign-in, add/delete/undo, bulk upload, reports, categories |

End-to-end tests need the app running (`npm run dev` + the API) with the demo data and the dev admin account. For bulk-upload tests without a Celery worker, start Django with `IMPORTS_RUN_INLINE=true`.

### Continuous integration

Every push and pull request runs `.github/workflows/ci.yml` on GitHub Actions:

1. **Backend** — ruff, missing-migration check, Django's production deploy check, pytest with coverage (PostGIS + Redis service containers).
2. **Frontend** — ESLint, TypeScript, Vitest, production build.
3. **End-to-end** — starts Django and the Next.js production server, seeds demo data, runs all Playwright tests on desktop and phone; the HTML report is uploaded when anything fails.
4. **Docker** — validates `docker-compose.prod.yml` and builds both production images (amd64 on every push, amd64 + arm64 on `main`).

When CI passes on `main`, `.github/workflows/deploy.yml` deploys to the server over SSH and smoke-tests the live site. Dependabot opens weekly update PRs.

---

## What it does

### Public map

- **Browse** (`/`) — every service in the visible map area, clustered with colour-coded donut clusters. Pan and zoom to load more. Filter by one or more categories; a group such as *Health* includes its children (Hospitals, Pharmacies, Blood Banks).
- **Nearby** (`/nearby`) — pick a point (search, "locate me", right-click / long-press, or drag the centre pin) and a radius from 0.5 to 50 km. Results are numbered, sorted by real distance (PostGIS `ST_DWithin` on a GiST index), and paginated with "Load more".
- **Smart search** — one box that understands coordinates (`18.5204, 73.8567`, with swapped-coordinate detection), category names and aliases ("cash machine" → ATMs), service names (trigram index), and place names via OpenStreetMap Nominatim on Enter.
- **Service page** (`/services/<id>`) — server-rendered details, call and directions buttons, nearby alternatives, and a "Report an issue" form for visitors.
- **Shareable URLs** — the map position, radius and filters live in the URL.
- **Live API panel** — press `P` or use the panel in the corner to see each request's time and whether Redis served it (`X-Cache: HIT/MISS`), plus the remaining rate-limit allowance.
- **Friendly limits** — when the search limit is reached, a countdown banner replaces errors and the controls pause until it resets.
- **Keyboard:** `/` search, `L` locate me, `[` `]` radius, `P` performance panel.
- Dark mode, mobile bottom sheet, offline banner, reduced-motion support.

### Admin panel (`/admin`)

- **Dashboard** — totals, services per category, recent changes.
- **Services** — search, filter, sort, paginate; add/edit with a map picker, pasted coordinates and a live card preview; delete with **Undo**; restore from the Deleted tab; export to CSV (formula-safe).
- **Optimistic locking** — if two admins edit the same service, the second save gets a clear "someone else changed this" message instead of overwriting.
- **Categories** — open-ended: add, rename, recolour, group, hide, merge duplicates (the old name becomes a search alias), and delete only when unused.
- **Visitor reports** — queue of reports with per-service counts; resolve, dismiss, undo.
- **Bulk upload** — CSV or JSON, up to 10,000 rows / 5 MB. The browser previews the first 100 rows and flags problems before upload; the server processes in batches of 500 in the background, skips duplicates, creates or rejects unknown categories (your choice), and gives a downloadable error report with the line number and reason for every failed row. Import history is kept.

---

## API overview

All endpoints are under `/api/v1/`. Full schema: `/api/v1/docs/` or `docs/openapi.yaml`.

| Method | Path | Notes |
|---|---|---|
| GET | `/services/?bbox=w,s,e,n&category=atm,shop` | Markers in the map area (max 2,000; `truncated` flag) |
| GET | `/services/nearby/?lat=&lng=&radius_km=&category=&limit=&cursor=` | Sorted by distance, keyset pagination |
| GET | `/services/{id}/` | Details (`?lat=&lng=` adds distance) |
| POST | `/services/{id}/reports/` | Visitor report (5/hour per IP, deduplicated for 24 h) |
| GET | `/categories/` | Active categories with counts |
| GET | `/geocode/?q=` | Nominatim proxy (1 request/second, cached 7 days) |
| POST | `/auth/login/` `/auth/refresh/` `/auth/logout/` | JWT; login locks after 5 failures in 15 min |
| GET/POST | `/admin/services/` | List (filters, ordering, pages) / create |
| GET/PATCH/DELETE | `/admin/services/{id}/` | `version` in PATCH → 409 on conflict; DELETE is a soft delete |
| POST | `/admin/services/{id}/restore/` | Undo a delete |
| GET | `/admin/services/export/` | Streaming CSV |
| POST | `/admin/services/bulk-upload/` | Multipart file → 202 with job id |
| GET | `/admin/bulk-jobs/` `/admin/bulk-jobs/{id}/` `/admin/bulk-jobs/{id}/errors.csv` | Progress, history, error report |
| CRUD | `/admin/categories/` `/admin/categories/{slug}/merge/` | Category management |
| GET/PATCH | `/admin/reports/` `/admin/reports/{id}/` | Report queue |
| GET | `/admin/stats/` | Dashboard numbers |
| GET | `/health/` | Database and Redis status |

Every error uses one shape:

```json
{ "error": { "code": "invalid_parameter", "message": "Radius must be between 0.1 and 50 km.", "fields": {} }, "request_id": "…" }
```

Every response carries `X-Request-ID`; rate-limited endpoints add `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` on 429.

---

## How it is built for speed and safety

| Concern | Approach |
|---|---|
| Distance queries | `geography(Point, 4326)` column with a GiST index; `ST_DWithin` filters, `ST_Distance` sorts. Category filter is an `EXISTS` subquery so rows are never duplicated. |
| Name search | `pg_trgm` GIN index |
| Caching | Redis, keyed by rounded inputs (coordinates to 4 decimals ≈ 11 m, radius to 0.1 km). One version counter is bumped after every write commits, so all cached lists go stale at once. A short lock stops many requests rebuilding the same entry. Redis down → the API still answers from the database. |
| Pagination | Keyset cursors on (distance, id) for nearby; no `OFFSET` scans. |
| Map payload | Browse returns compact markers only; the map snaps the area to a ~1 km grid so small pans reuse cached responses. |
| Rate limits | Per IP for public endpoints (search 30/min, general 120/min, reports 5/hour), per user for admin, separate limits for login and token refresh. All configurable in `.env`. |
| Single address | The browser calls `/api/v1` on the app's own origin and Next.js forwards it to Django, so there is no CORS setup and one URL works locally and in production. |
| Admin sessions | Access token kept in memory only; refresh token in an `httpOnly`, `SameSite=Strict` cookie set by a Next.js route handler. Refresh tokens rotate and are blacklisted on logout. Tabs share new tokens through `BroadcastChannel` so they don't race. |
| Uploads | Size, row, encoding (BOM, UTF-16), separator and JSON-shape checks; formula-escaping on export; duplicates detected by name + category + coordinates to 5 decimals. |

Edge cases are catalogued in the project docs (117 cases covering location, search, map, admin, upload, auth, rate limits and network failures).

---

## Project layout

```
backend/
  config/            settings (base, dev, test, prod), urls, celery, OpenAPI annotations
  apps/core/         request IDs, JSON logging, error envelope, throttles, cache service, cursors
  apps/catalog/      categories (groups, aliases, merge)
  apps/services/     services, spatial queries, public + admin views, demo data seeder
  apps/accounts/     JWT login/refresh/logout, lockout
  apps/reports/      visitor reports
  apps/imports/      bulk upload parsing, processing, Celery task
  apps/geocoding/    Nominatim proxy
  tests/
frontend/
  src/app/           pages: /, /nearby, /services/[id], /admin/*, auth route handlers
  src/components/    map, explorer, service page, admin UI
  src/lib/           API client, queries, geo helpers, admin auth
  src/store/         UI state (Zustand)
sample_data/         services.csv (500 rows), services.json, services_with_errors.csv, template.csv
docs/openapi.yaml
deploy/              Caddyfile, deploy.sh, backup.sh, setup-server.sh
.github/workflows/   ci.yml (all tests + image builds), deploy.yml (SSH deploy after green CI)
docker-compose.yml        local development (db, redis; --profile full adds api + worker)
docker-compose.prod.yml   production stack
```

---

## Demo script (5 minutes)

1. Open http://localhost:3000 — Pune loads with clustered pins. Switch to Nashik and back.
2. Type `cash machine` in the search box → ATMs filter. Type `18.5204, 73.8567` → jumps there.
3. Click **Nearest hospital** → nearby mode, 5 km, numbered results with distances. Drag the radius handle on the map.
4. Press `P`: repeat a search and watch `MISS` turn into `HIT`.
5. Open a service → details, directions, nearby alternatives → **Report an issue**.
6. Go to `/admin`, sign in. Add a service by clicking the map. Delete it, press **Undo**.
7. **Bulk upload** `sample_data/services_with_errors.csv` → preview flags bad rows → import → download the error report.
8. **Reports** → resolve the report from step 5. **Categories** → merge or group a category and watch the map filter update.

To demo the rate-limit countdown, set `THROTTLE_SEARCH=5/min` and restart the API.

---

## Live hosting (free, no credit card)

The free setup is **Vercel** (website) + **Render** (API and cache, from `render.yaml`) + **Aiven** (PostgreSQL with PostGIS). Step-by-step instructions are in [docs/HOSTING.md](docs/HOSTING.md). Free Render services sleep when idle; the site shows a "Starting up the server…" note and retries by itself, and an uptime monitor keeps it awake.

## Deployment on your own server (Docker Compose)

For a server you control (for example an Oracle Cloud Always Free Arm VM, which needs a card to sign up), everything runs with Docker Compose (`docker-compose.prod.yml`): Caddy (automatic HTTPS) → Next.js and Django/gunicorn, plus PostGIS, Redis and a Celery worker.

**1. Server** — create an Oracle Cloud *Ampere A1* instance (Ubuntu 24.04, 2 OCPU / 12 GB), add ingress rules for TCP 80 and 443 (and UDP 443) to its VCN security list, then on the server:

```bash
bash setup-server.sh          # from deploy/: Docker, firewall rules (Oracle images block 80/443), swap
git clone https://github.com/<you>/<repo>.git /opt/nearby && cd /opt/nearby
cp .env.prod.example .env.prod && nano .env.prod      # address, secrets (openssl rand -base64 48)
bash deploy/deploy.sh
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api python manage.py createsuperuser
```

**2. Address** — point a free DuckDNS subdomain (or your own domain) at the server's public IP. Caddy gets the HTTPS certificate on first start.

**3. Automatic deploys** — in GitHub: *Settings → Secrets and variables → Actions*, add secrets `DEPLOY_HOST`, `DEPLOY_USER` (`ubuntu`), `DEPLOY_SSH_KEY` (a private key whose public half is in the server's `~/.ssh/authorized_keys`) and the variable `SITE_URL`. Every green build on `main` then deploys itself.

**4. Backups** — `crontab -e` → `30 2 * * * bash /opt/nearby/deploy/backup.sh >> /opt/nearby/backups/backup.log 2>&1` (keeps 14 days; restore command is in the script).

**Try the production stack locally first** (Docker Desktop): set `SITE_ADDRESS=localhost` in `.env.prod`, run `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build`, open https://localhost (accept the local certificate).

Notes:
- Upgrade the Oracle account to *Pay As You Go* (still free within the Always Free limits) so an idle demo server isn't reclaimed.
- The database image is `imresamu/postgis` (multi-arch build of the official image) because `postgis/postgis` has no arm64 build.
- The browser always calls `/api/v1` on the app's own address. In production Caddy sends it straight to Django; in development Next.js forwards it to `API_PROXY_TARGET` (default `http://localhost:8000`).

## Data and attribution

Map tiles © OpenStreetMap contributors (standard tile server; set `NEXT_PUBLIC_TILE_URL` to use another provider). Place search by Nominatim / OpenStreetMap. Demo services are generated and fictional.
