#!/usr/bin/env bash
# Build and (re)start the production stack. Safe to run repeatedly; used by the GitHub deploy workflow.
#   bash deploy/deploy.sh            # deploy whatever is checked out
#   bash deploy/deploy.sh --pull     # git pull first
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.prod"
[ -f .env.prod ] || { echo "Missing .env.prod — copy .env.prod.example and fill it in."; exit 1; }

if [ "${1:-}" = "--pull" ]; then
  git fetch --quiet origin
  git reset --hard "origin/${DEPLOY_BRANCH:-main}"
  # This file may have just changed: restart on the fresh copy instead of finishing the old one.
  exec bash deploy/deploy.sh
fi

echo "==> Building images"
$COMPOSE build --pull

echo "==> Starting services (migrations run when the API starts)"
$COMPOSE up -d --remove-orphans

echo "==> Waiting for the API to report healthy"
for i in $(seq 1 60); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$($COMPOSE ps -q api)" 2>/dev/null || echo starting)
  [ "$status" = "healthy" ] && break
  sleep 3
done
[ "$status" = "healthy" ] || { echo "API did not become healthy:"; $COMPOSE logs --tail=80 api; exit 1; }

# Warm the caches so the first real visitor gets fast responses.
SITE=$(grep -E '^SITE_ADDRESS=' .env.prod | cut -d= -f2)
for path in "/" "/nearby" "/api/v1/categories/" "/api/v1/services/nearby/?lat=18.5204&lng=73.8567&radius_km=5" \
            "/api/v1/services/nearby/?lat=19.9975&lng=73.7898&radius_km=5"; do
  curl -fsS -o /dev/null --max-time 20 "https://${SITE}${path}" || echo "  (warm-up of ${path} failed; check DNS/HTTPS)"
done

docker image prune -f >/dev/null
echo "==> Deployed: https://${SITE}"
