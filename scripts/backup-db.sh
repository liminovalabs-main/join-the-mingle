#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE="${PROJECT_DIR}/.env.production"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/mingler}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/mingler_db_${TIMESTAMP}.dump"

if [ ! -f "$ENV_FILE" ]; then
    echo "ERROR: ${ENV_FILE} not found."
    exit 1
fi

mkdir -p "${BACKUP_DIR}"

COMPOSE="docker compose --env-file ${ENV_FILE} -f ${PROJECT_DIR}/compose.yaml"

echo "[$(date -u)] Creating PostgreSQL custom-format backup -> ${BACKUP_FILE}"
$COMPOSE exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "${BACKUP_FILE}"

# Verify backup is non-empty and restrict file permissions
test -s "${BACKUP_FILE}"
chmod 600 "${BACKUP_FILE}"

FILE_SIZE="$(du -h "${BACKUP_FILE}" | cut -f1)"
echo "[$(date -u)] Local backup verified: ${BACKUP_FILE} (${FILE_SIZE})"

# Optional off-server upload (e.g., Cloudflare R2 / S3 via rclone)
RCLONE_REMOTE=$(grep -E '^BACKUP_RCLONE_REMOTE=' "$ENV_FILE" | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r' || true)
if [ -n "${RCLONE_REMOTE}" ] && command -v rclone >/dev/null 2>&1; then
    echo "[$(date -u)] Syncing backup off-server to ${RCLONE_REMOTE}..."
    rclone copy "${BACKUP_FILE}" "${RCLONE_REMOTE}"
    echo "[$(date -u)] Off-server upload complete."
fi

# Retain 14 days of local backups
find "${BACKUP_DIR}" -name "mingler_db_*.dump" -type f -mtime +14 -delete
echo "[$(date -u)] Backup rotation complete (14-day retention)."
