# Development guide

For contributors: running parts of the stack by hand, tests, CI/CD and self-hosting.

## Run the app without Docker

You still need PostgreSQL with PostGIS and Redis; the easiest way is `docker compose up -d db redis`.

### Backend (Django)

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

### Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000, forwards /api/v1 to http://localhost:8000
```

Settings live in `frontend/.env.example` (copy to `.env.local` to change them).

## Tests

| Suite | Command | What it covers |
|---|---|---|
| Backend lint | `cd backend && ruff check . && ruff format --check .` | Style, bugs, Django and security rules |
| Backend tests | `cd backend && pytest --cov=apps` | 45 tests against real PostGIS + Redis (~85% coverage) |
| Frontend checks | `cd frontend && npm run lint && npm run typecheck` | ESLint and TypeScript |
| Frontend unit tests | `cd frontend && npm test` | 25 Vitest tests: distances, coordinate parsing, safe links, API client, retry policy |
| End-to-end | `cd frontend && npx playwright install chromium && npm run test:e2e` | 18 browser tests on desktop and phone: map, filters, nearby sorting, search, service page, admin sign-in, add/delete/undo, bulk upload, reports, categories |

End-to-end tests need the app running with the demo data and the local admin account; the easiest way is `docker compose up --build` in another terminal. When running Django by hand without a Celery worker, start it with `IMPORTS_RUN_INLINE=true` so bulk uploads are processed.

## Continuous integration and deployment

Every push and pull request runs `.github/workflows/ci.yml` on GitHub Actions:

1. **Backend** — ruff, missing-migration check, Django's production deploy check, pytest with coverage (PostGIS + Redis service containers).
2. **Frontend** — ESLint, TypeScript, Vitest, production build.
3. **End-to-end** — starts Django and the Next.js production server, seeds demo data, runs all Playwright tests on desktop and phone; the HTML report is uploaded when anything fails.
4. **Docker** — validates both Compose files, builds the production images natively on amd64 and arm64, runs Django's strict deploy check inside the image, and proves the README's `docker compose up` quick start works.

When CI passes on `main`, Render redeploys the API (`autoDeployTrigger: checksPass`) and Vercel redeploys the site. For a self-hosted server, `.github/workflows/deploy.yml` deploys over SSH. Dependabot opens weekly minor/patch update PRs.

## Self-hosting on your own server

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

## Demo script for reviewers (5 minutes)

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
