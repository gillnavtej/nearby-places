# Architecture and features

The big picture first, then the details. For running the app, see the [README](../README.md).

```
Browser ──> Next.js (map app + admin, /api/v1 forwarded) ──> Django REST API ──> PostgreSQL + PostGIS
                                                                 ├──> Redis (cache, rate limits)
                                                                 └──> Celery worker (bulk imports)
```

## Features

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
| GET | `/auth/me/` | Signed-in admin's profile (username, email, last sign-in) |
| POST | `/auth/change-password/` | Needs the current password; signs out every other session, returns fresh tokens |
| POST | `/auth/password-reset/` `/auth/password-reset/confirm/` | Emailed one-hour, single-use link; same reply for unknown emails; 5/hour per IP |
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
  apps/accounts/     JWT login/refresh/logout, lockout, change password, password reset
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
docker-compose.yml        run everything locally (docker compose up)
docker-compose.prod.yml   production stack
```

---
