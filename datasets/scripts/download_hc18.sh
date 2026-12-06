#!/usr/bin/env bash
# HC18 fetal head circumference (Radboud UMC), Zenodo record 1327317.
set -euo pipefail
D=datasets/raw/hc18; mkdir -p "$D"; cd "$D"
for f in training_set.zip test_set.zip training_set_pixel_size_and_HC.csv test_set_pixel_size.csv; do
  curl -fL -o "$f" "https://zenodo.org/records/1327317/files/$f?download=1"
done
unzip -oq training_set.zip && unzip -oq test_set.zip
echo "Check MD5s against https://zenodo.org/records/1327317 and confirm the licence on the record."
