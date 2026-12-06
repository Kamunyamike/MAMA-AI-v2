#!/usr/bin/env bash
# Maternal-fetal planes from five African countries (Sendra-Balcells et al.), Zenodo 7540448, CC BY 4.0.
set -euo pipefail
D=datasets/raw/african_planes; mkdir -p "$D"; cd "$D"
curl -fL -o Zenodo_dataset.tar.xz "https://zenodo.org/records/7540448/files/Zenodo_dataset.tar.xz?download=1"
tar -xJf Zenodo_dataset.tar.xz
