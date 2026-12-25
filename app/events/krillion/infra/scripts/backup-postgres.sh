#!/usr/bin/env bash
set -euo pipefail

# Nightly PostgreSQL backup script for Krillion (Contract M6 step 9).
# Recommended cron entry (runs daily at 03:00 UTC):
#   0 3 * * * /opt/krillion/infra/scripts/backup-postgres.sh >> /var/log/krillion-backup.log 2>&1

CONTAINER_NAME="${CONTAINER_NAME:-krillion-prod-postgres}"
POSTGRES_USER="${POSTGRES_USER:-krillion}"
POSTGRES_DB="${POSTGRES_DB:-krillion}"
BACKUP_DIR="${BACKUP_DIR:-/opt/krillion/infra/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "${BACKUP_DIR}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/${POSTGRES_DB}-${TIMESTAMP}.dump"

echo "[backup] Starting dump of ${POSTGRES_DB} from ${CONTAINER_NAME} -> ${BACKUP_FILE}"
docker exec "${CONTAINER_NAME}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${BACKUP_FILE}"

# Verify archive header can be read
pg_restore --list "${BACKUP_FILE}" > /dev/null 2>&1 || \
  docker exec -i "${CONTAINER_NAME}" pg_restore --list < "${BACKUP_FILE}" > /dev/null

sha256sum "${BACKUP_FILE}" > "${BACKUP_FILE}.sha256"

echo "[backup] Verified ${BACKUP_FILE} ($(du -h "${BACKUP_FILE}" | cut -f1))"

# Prune backups older than retention window
find "${BACKUP_DIR}" -type f \( -name "*.dump" -o -name "*.dump.sha256" \) -mtime +"${RETENTION_DAYS}" -delete
echo "[backup] Cleanup complete (retained last ${RETENTION_DAYS} days)."
