# Datasets

Raw data is never committed. Scripts download into `datasets/raw/<name>/` and verify checksums where the publisher provides them. Read each data card and the publisher's licence before use. See the **Dataset report** tab of the research dossier for the full assessment and the recommended combination.

| Dataset | Script | Loader (`mama_ai.data.datasets`) | Use |
|---|---|---|---|
| HC18 (Zenodo 1327317) | `scripts/download_hc18.sh` | `HC18Dataset` | segmentation pre-training |
| FETAL_PLANES_DB (Zenodo 3904280) | `scripts/download_fetal_planes.sh` | `FetalPlanesDataset` | encoder pre-training |
| African five-country planes (Zenodo 7540448) | `scripts/download_african_planes.sh` | `FetalPlanesDataset` | domain-shift test |
| FUSEP (GitHub) | `scripts/download_fusep.sh` | `FUSEPDataset` | multi-centre robustness |
| Local placental masks (CVAT export) | n/a | `PlacentaMaskDataset` | placenta segmentation |
| Paired study CSV | n/a | `PairedStudyDataset` | target task (see `study_data_dictionary.csv`) |
| Synthetic | `../simulation/generate_cases.py` | `mama_ai.data.synthetic` | engineering only |
