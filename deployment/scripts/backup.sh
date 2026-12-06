#!/usr/bin/env bash
# Nightly backup: PostgreSQL dump + object-store mirror. Schedule with cron, e.g. 15 2 * * *
set -euo pipefail
STAMP=$(date +%Y%m%d-%H%M); OUT=${BACKUP_DIR:-./backups}/$STAMP; mkdir -p "$OUT"
docker compose exec -T db pg_dump -U mama -Fc mama_ai > "$OUT/mama_ai.dump"
docker compose exec -T minio sh -c 'tar -C /data -cz .' > "$OUT/objects.tgz"
sha256sum "$OUT"/* > "$OUT/SHA256SUMS"
find "${BACKUP_DIR:-./backups}" -maxdepth 1 -type d -mtime +${RETENTION_DAYS:-30} -exec rm -rf {} +
echo "backup written to $OUT"
