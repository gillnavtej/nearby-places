# Nearby Services

Find hospitals, ATMs, shops and other services near any point on a map, and manage them from an admin panel.

[![CI](https://github.com/gillnavtej/nearby-places/actions/workflows/ci.yml/badge.svg)](https://github.com/gillnavtej/nearby-places/actions/workflows/ci.yml)

- **Map:** browse services, filter by category, search by name, place or coordinates
- **Nearby search:** pick a point and a radius; results sorted by real distance
- **Admin panel:** secure sign-in (JWT, lockout, password reset by email, change password), add, edit and delete services, manage categories, review visitor reports, bulk-upload CSV/JSON files
- **Demo data:** 1,500 services across Pune and Nashik, loaded automatically

Built with Django + PostGIS (API) and Next.js + Leaflet (website).

---

## Run it on your computer

You only need **[Docker Desktop](https://www.docker.com/products/docker-desktop/)** (Windows, Mac or Linux). Start it, then:

```bash
git clone https://github.com/gillnavtej/nearby-places.git
cd nearby-places
docker compose up --build
```

The first start takes a few minutes: it builds the app, creates the database and loads the demo data. When the logs settle, open:

| Page | Address |
|---|---|
| Map | http://localhost:3000 |
| Nearby search | http://localhost:3000/nearby |
| Admin panel | http://localhost:3000/admin (user `admin`, password `admin12345`) |
| Test inbox (password-reset emails) | http://localhost:8025 |
| API reference | http://localhost:8000/api/v1/docs/ |

To stop, press `Ctrl+C`. To start again later, run `docker compose up` (no rebuild needed). To wipe the data and start fresh, run `docker compose down -v`.

> The `admin` / `admin12345` account exists only in this local setup. Hosted versions use a password you choose.

---

## Try it in 2 minutes

1. **Map:** open http://localhost:3000. Switch between Pune and Nashik, and tap a category chip such as *ATMs*.
2. **Search:** type `cash machine`, a service name, or coordinates like `18.5204, 73.8567` in the search box.
3. **Nearby:** click **Nearest hospital**, or right-click anywhere on the map, then drag the radius handle.
4. **Details:** click a result, then **Details**, for directions, contact info and nearby alternatives.
5. **Admin:** sign in at `/admin`. Add a service by clicking the map, delete it and press **Undo**, or open **Bulk upload** with `sample_data/services_with_errors.csv` to see row-by-row error reporting. **Forgot password?** on the sign-in page sends a reset link to `admin@example.com`; open the test inbox at http://localhost:8025 to read it and click the link.

Tip: press `P` on the map to open the live API panel, which shows response times and when results come from the cache.

---

## How it's built

```
Browser ──> Next.js website ──/api/v1──> Django REST API ──> PostgreSQL + PostGIS
            (map, admin)                      ├──> Redis (cache + rate limits)
                                              └──> Celery worker (bulk imports)
```

- **Layered backend:** views (HTTP only) → services (business rules) → repositories (all database and geo queries), with settings per environment (`dev`, `test`, `prod`) read from environment variables.
- **Geospatial search:** a PostGIS `geography` column with a GiST index; nearby search uses `ST_DWithin` + `ST_Distance`, sorted by real distance with keyset pagination.
- **Caching:** Redis caches public reads (map area, nearby, details, categories) with keys rounded to ~11 m. One version counter expires everything after any admin change, and if Redis is down the API keeps working from the database.
- **Rate limiting:** per IP for public endpoints and per user for admin, with separate limits for sign-in and token refresh; `X-RateLimit-*` headers, and a friendly countdown on the site.
- **Security:** JWT for admins, with the refresh token in an httpOnly cookie and rotated on use; sign-in lockout; strict input validation; one consistent error format with request IDs; CSV formula escaping; production settings that refuse weak secrets.
- **Frontend:** Next.js App Router; TanStack Query for server data and Zustand for map state; Leaflet with category clustering; URL-synced filters; skeletons, offline and rate-limit states.
- **Production readiness:** structured JSON logs, a health endpoint, Docker images for amd64/arm64, and CI running lint, 88 automated tests and image builds on every push.

Full details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## For developers

| I want to… | Go to |
|---|---|
| Understand how it's built: features, API, data model, performance | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Run parts without Docker, run the tests, see how CI/CD works | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| Host it on my own server with Docker Compose | [docs/DEVELOPMENT.md#self-hosting-on-your-own-server](docs/DEVELOPMENT.md#self-hosting-on-your-own-server) |
| Call the API from Postman | Import [docs/openapi.yaml](docs/openapi.yaml) |

**Quality checks:** every push runs 45 backend tests, 25 frontend unit tests and 18 browser tests (desktop and phone), lint and type checks, and production image builds, on GitHub Actions.

**Project layout:**

```
backend/       Django REST API (GeoDjango, PostGIS, Redis, Celery)
frontend/      Next.js website: map, nearby search, admin panel
sample_data/   CSV/JSON files for trying bulk upload
docs/          Architecture, development, hosting, API schema
deploy/        Scripts for self-hosting (Caddy, deploy, backup)
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `port is already allocated` | Another app is using port 3000, 8000, 5432 or 6379. Stop it, or stop other Docker containers in Docker Desktop. |
| The map shows but no pins | Wait a moment on first start (the demo data is still loading), then refresh. |
| `docker: command not found` | Install and start Docker Desktop, then open a new terminal. |
| Changed the code but nothing changed | Rebuild with `docker compose up --build`. |

---

Map data © OpenStreetMap contributors. Place search by Nominatim. Demo services are generated and fictional.
