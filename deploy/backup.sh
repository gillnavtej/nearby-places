#!/usr/bin/env bash
# Nightly database backup, kept for 14 days. Install with:  crontab -e
#   30 2 * * * bash /opt/nearby/deploy/backup.sh >> /opt/nearby/backups/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
set -a; . ./.env.prod; set +a
file="backups/nearby-$(date +%Y%m%d-%H%M).sql.gz"
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T db \
  pg_dump -U "${POSTGRES_USER:-nearby}" -d "${POSTGRES_DB:-nearby}" --no-owner | gzip > "$file"
find backups -name 'nearby-*.sql.gz' -mtime +14 -delete
echo "$(date -Is) backup written: $file ($(du -h "$file" | cut -f1))"
# Restore:  gunzip -c backups/FILE.sql.gz | docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T db psql -U nearby -d nearby
