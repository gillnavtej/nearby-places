# Hosting for free, no credit card

| Part | Service | Plan | Notes |
|---|---|---|---|
| Website (Next.js) | Vercel | Hobby | Personal, non-commercial use; region `sin1` (Singapore) |
| API (Django) + cache (Redis) | Render | Free | Set up from `render.yaml`; Singapore; sleeps after 15 min idle |
| Database (PostgreSQL + PostGIS) | Aiven | Free | Always on, 1 GB, no time limit |

```
Browser ──> Vercel (website, /api/v1 forwarded) ──> Render (Django API) ──> Aiven (PostGIS)
                                                          └──> Render Key Value (cache)
```

The browser only ever talks to the Vercel address. Vercel forwards `/api/v1/...` to Render, so there is no CORS setup for the public site.

Sign in to all three services with your GitHub account. That way Render and Vercel can see the repository.

---

## 1. Database — Aiven (about 5 minutes)

1. Go to **aiven.io** and sign up (GitHub sign-in works).
2. Create a service and choose **PostgreSQL**, then choose the **Free** plan.
3. Pick a region close to Singapore if you're offered a choice; that's where the API runs.
4. Name it `nearby-db` and create it. Wait until its status is **Running** (a few minutes).
5. On the service's overview page, copy the **Service URI**. It looks like
   `postgres://avnadmin:PASSWORD@nearby-db-xxxx.aivencloud.com:12345/defaultdb?sslmode=require`

You don't need to enable PostGIS yourself. The API's first start runs the migrations, which enable `postgis` and `pg_trgm`.

## 2. API and cache — Render (about 10 minutes, mostly waiting for the build)

1. Go to **render.com** and sign up with GitHub. When asked, allow access to `gillnavtej/nearby-places`.
2. Click **New → Blueprint** and choose the `nearby-places` repository. Render reads `render.yaml` and shows two resources: `nearby-api` (web service) and `nearby-cache` (Key Value), both on the free plan in Singapore.
3. Fill in the values it asks for:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | The Aiven Service URI from step 1 |
   | `DJANGO_SUPERUSER_PASSWORD` | A strong password for the `admin` account (you'll use it at `/admin`) |
   | `CORS_ALLOWED_ORIGINS` | `https://nearby-places.vercel.app` (fix it in step 4 if Vercel gives you a different address) |
   | `CSRF_TRUSTED_ORIGINS` | the same address |

4. Click **Apply**. The first build takes about 5–8 minutes. On first start the API runs the migrations, loads the 1,500 demo services for Pune and Nashik, and creates the admin user.
5. When it shows **Live**, open `https://<your-service>.onrender.com/api/v1/health/`. You should see `{"status": "ok", "database": "ok", "redis": "ok"}`. The exact address is shown at the top of the service page.

Render deploys again by itself after every push to `main` once GitHub CI has passed (`autoDeployTrigger: checksPass`).

## 3. Website — Vercel (about 5 minutes)

1. Go to **vercel.com** and sign up with GitHub (Hobby plan).
2. Click **Add New → Project** and import `gillnavtej/nearby-places`.
3. Set **Root Directory** to `frontend`. Vercel detects Next.js by itself.
4. Under **Environment Variables**, add
   `API_PROXY_TARGET` = your Render address, e.g. `https://nearby-api.onrender.com` (no trailing slash).
5. Click **Deploy**. When it finishes you get the site's address, usually `https://nearby-places.vercel.app` or similar.

Vercel deploys again after every push to `main`, and gives each pull request its own preview link.

## 4. Connect the two addresses

If the Vercel address isn't exactly what you entered in Render: in Render, open `nearby-api` → **Environment** and set `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` to the real Vercel address, then save (Render restarts the API).

If you change `API_PROXY_TARGET` in Vercel later, redeploy the site, because the forwarding rule is fixed at build time.

## 5. Keep the API awake (recommended)

Free Render services sleep after 15 minutes without traffic, and the first request then takes about a minute. The site handles this: it shows a "Starting up the server…" note and loads results by itself. Reviewers shouldn't have to wait, though. Do both of these:

1. **UptimeRobot** (free, no card): sign up at uptimerobot.com and add an **HTTP(s)** monitor for
   `https://<your-service>.onrender.com/api/v1/health/` every **5 minutes**. You also get an email if the API goes down.
2. **GitHub** (backup): in the repository, go to **Settings → Secrets and variables → Actions → Variables** and add
   `API_HEALTH_URL` = the same health address. The `Keep API warm` workflow then pings it every 10 minutes. GitHub may run scheduled jobs late, which is why UptimeRobot comes first.

One service running all month fits in Render's 750 free instance hours.

## 6. Check it

- Open the Vercel address: the Pune map should fill with pins. Switch to Nashik.
- Open `/nearby`, then a service page.
- Sign in at `/admin` as `admin` with the password from step 2. Then try **Bulk upload** with `sample_data/services_with_errors.csv`.
- Open `/api/v1/docs/` on the Render address for the API reference.

## Limits of the free setup

- The API has 512 MB of memory and a fraction of a CPU: fine for a demo, slow under heavy load.
- There's no background worker on the free plan, so bulk uploads run inside the API process (`IMPORTS_RUN_INLINE=true`). Files up to 10,000 rows are fine.
- The cache lives in memory only and starts empty after a restart.
- Vercel Hobby is for non-commercial use. For a commercial launch, move to paid plans or self-host with Docker Compose (see docs/DEVELOPMENT.md).
- Aiven's free database has 1 GB of storage, far more than the demo data needs.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Render build fails | Open the deploy log. Most often a variable is missing; check `DATABASE_URL` is set. |
| Health shows `"database": "down"` | Check the Aiven service is **Running** and the URI was pasted whole, including `?sslmode=require`. |
| Site loads but the list says "Starting up the server…" for minutes | Open the Render health address directly. If it fails, check the Render logs. |
| Admin sign-in says the server is starting | Wait a minute (cold start) and try again. |
| `DisallowedHost` in Render logs | Render sets its own host name automatically; for a custom domain, add it to `ALLOWED_HOSTS`. |
