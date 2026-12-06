#!/usr/bin/env bash
# FUSEP early-pregnancy multi-centre benchmark. Confirm licence/terms with the authors before use.
set -euo pipefail
mkdir -p datasets/raw && git clone --depth 1 https://github.com/LiwenWang919/FUSEP datasets/raw/fusep
echo "Follow the repository README for the image download links."
