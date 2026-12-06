#!/usr/bin/env bash
# Copy the static export to ./artifact-out with _next/ renamed to nxt/ (hosts that reserve "_" paths, e.g. claude.ai artifacts).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf artifact-out && cp -r out artifact-out && mv artifact-out/_next artifact-out/nxt
grep -rl "/_next/" artifact-out | xargs sed -i 's#/_next/#/nxt/#g'
echo "artifact-out ready ($(find artifact-out -type f | wc -l) files)"
