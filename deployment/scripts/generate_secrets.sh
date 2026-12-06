#!/usr/bin/env bash
# Create .env with strong random secrets (run from repo root).
set -euo pipefail
[ -f .env ] && { echo ".env exists; refusing to overwrite"; exit 1; }
rand() { python3 -c "import secrets;print(secrets.token_hex($1))"; }
sed -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(rand 16)/" \
    -e "s/^SECRET_KEY=.*/SECRET_KEY=$(rand 32)/" \
    -e "s/^S3_SECRET_KEY=.*/S3_SECRET_KEY=$(rand 16)/" .env.example > .env
chmod 600 .env && echo "wrote .env"
