#!/usr/bin/env bash
# FETAL_PLANES_DB (BCNatal), Zenodo record 3904280.
set -euo pipefail
D=datasets/raw/fetal_planes; mkdir -p "$D"; cd "$D"
curl -fL -o FETAL_PLANES_ZENODO.zip "https://zenodo.org/records/3904280/files/FETAL_PLANES_ZENODO.zip?download=1"
unzip -oq FETAL_PLANES_ZENODO.zip
echo "Images in Images/, labels in FETAL_PLANES_DB_data.csv (semicolon-separated)."
