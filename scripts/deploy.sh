#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE="${PROJECT_DIR}/.env.production"
COMPOSE="docker compose --env-file ${ENV_FILE} -f ${PROJECT_DIR}/compose.yaml"

echo "============================================================"
echo " Mingler Production Deployment (Hostinger KVM 2)"
echo " Started: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "============================================================"

if [ ! -f "$ENV_FILE" ]; then
    echo "ERROR: ${ENV_FILE} not found."
    echo "Copy .env.production.example to .env.production, fill live secrets, and run: chmod 600 .env.production"
    exit 1
fi

# Extract DOMAIN for public smoke test (without printing any secrets)
DOMAIN=$(grep -E '^DOMAIN=' "$ENV_FILE" | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r' || true)
DOMAIN="${DOMAIN:-mingler.co.uk}"

echo "[1/8] Pulling latest approved commit from origin/main..."
git fetch origin main
git checkout main
git pull --ff-only origin main
DEPLOY_SHA="$(git rev-parse --short HEAD)"
echo "Target commit: ${DEPLOY_SHA}"

echo "[2/8] Validating Docker Compose manifest..."
$COMPOSE config --quiet

echo "[3/8] Starting PostgreSQL and Redis..."
$COMPOSE up -d db redis
echo "Waiting for PostgreSQL readiness..."
$COMPOSE exec -T db sh -c 'until pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"; do sleep 1; done'

echo "[4/8] Taking pre-migration safety backup..."
if [ -x "${PROJECT_DIR}/scripts/backup-db.sh" ]; then
    "${PROJECT_DIR}/scripts/backup-db.sh" || echo "WARN: Pre-migration backup skipped (fresh DB or backup dir permissions)."
fi

echo "[5/8] Building backend and frontend production images..."
$COMPOSE build --pull backend frontend

echo "[6/8] Applying Django database migrations and collecting static assets..."
$COMPOSE run --rm backend python manage.py migrate --noinput
$COMPOSE run --rm backend python manage.py collectstatic --noinput
$COMPOSE run --rm backend python manage.py check --deploy || true

echo "[7/8] Recreating production containers..."
$COMPOSE up -d --remove-orphans

echo "[8/8] Verifying internal and public health probes..."
for i in $(seq 1 12); do
    if $COMPOSE exec -T backend curl -fsS http://127.0.0.1:8000/health/ >/dev/null 2>&1; then
        echo "Internal backend health check: OK"
        break
    fi
    if [ "$i" -eq 12 ]; then
        echo "ERROR: Internal backend health check failed!"
        $COMPOSE logs --tail=60 backend
        exit 1
    fi
    sleep 3
done

if curl -fsS --max-time 10 "https://${DOMAIN}/health/" >/dev/null 2>&1; then
    echo "Public HTTPS health check (https://${DOMAIN}/health/): OK"
else
    echo "WARN: Public HTTPS check did not succeed yet (DNS or Caddy ACME certificate provisioning may still be in progress)."
fi

echo "${DEPLOY_SHA} $(date -u +%Y-%m-%dT%H:%M:%SZ)" > "${PROJECT_DIR}/.last_deployed_sha"
docker image prune -f >/dev/null 2>&1 || true

echo "============================================================"
echo " Mingler Deployment Complete! Commit: ${DEPLOY_SHA}"
echo " Live URL:   https://${DOMAIN}"
echo " Admin UI:   https://${DOMAIN}/admin"
echo "============================================================"
