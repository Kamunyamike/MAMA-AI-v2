"""Dataset adapters.

Real datasets are NOT bundled (licences, size, and patient privacy). Each
adapter expects the layout produced by `datasets/scripts/download_*.sh` and
returns (image, target, meta) tuples. All of them pass through the same
Standardisation Layer used in serving.

  HC18Dataset            - Zenodo 10.5281/zenodo.1327317 (fetal head ellipses -> masks)
  FetalPlanesDataset     - FETAL_PLANES_DB (Zenodo 3904280) and the African
                           five-country extension (Zenodo 7540448); plane labels
  FUSEPDataset           - FUSEP (github.com/LiwenWang919/FUSEP); box annotations
  PlacentaMaskDataset    - generic <root>/images/*.png + <root>/masks/*.png
                           (local KEMRI/partner placenta annotations, CVAT export)
  PairedStudyDataset     - the target study format: one row per scan in a CSV
                           with clinical columns + image path + outcome label
  SyntheticTorchDataset  - wraps mama_ai.data.synthetic for CPU experiments
"""
from __future__ import annotations

import csv
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from ..preprocessing.standardize import _resize, standardize


def standardize_with_mask(image, mask, size):
    st = standardize(image, size)
    x0, y0, x1, y1 = st.crop_box
    m = _resize(mask[y0:y1, x0:x1].astype(np.float32), size) > 0.5
    return st, m


def roi_crop(img: np.ndarray, mask: np.ndarray, out: int = 128, margin: float = 0.15) -> np.ndarray:
    """Crop the placenta bounding box (+margin) and resize -> ROI image."""
    if mask.sum() < 20:
        return _resize(img, out)
    ys, xs = np.nonzero(mask)
    h, w = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
    y0 = max(0, int(ys.min() - margin * h)); y1 = min(img.shape[0], int(ys.max() + margin * h) + 1)
    x0 = max(0, int(xs.min() - margin * w)); x1 = min(img.shape[1], int(xs.max() + margin * w) + 1)
    crop = img[y0:y1, x0:x1]
    return _resize(crop, out)


class HC18Dataset:
    def __init__(self, root: str | Path, size: int = 256):
        self.root, self.size = Path(root), size
        self.items = sorted(p for p in (self.root / "training_set").glob("*_HC.png"))

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        p = self.items[i]
        img = np.asarray(Image.open(p).convert("L"), np.float32) / 255.0
        ann = np.asarray(Image.open(p.with_name(p.stem + "_Annotation.png")).convert("L")) > 0
        # annotation is an ellipse outline -> fill
        from scipy import ndimage as ndi
        mask = ndi.binary_fill_holes(ann)
        st, m = standardize_with_mask(img, mask, self.size)
        return st.image, m, {"file": p.name, "quality": st.quality}


class FetalPlanesDataset:
    def __init__(self, root: str | Path, csv_name: str = "FETAL_PLANES_DB_data.csv", size: int = 256):
        self.root, self.size = Path(root), size
        with open(self.root / csv_name, newline="") as f:
            self.rows = list(csv.DictReader(f, delimiter=";"))
        self.classes = sorted({r["Plane"] for r in self.rows})

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        r = self.rows[i]
        img = Image.open(self.root / "Images" / f"{r['Image_name']}.png")
        st = standardize(img, self.size)
        return st.image, self.classes.index(r["Plane"]), {"patient": r.get("Patient_num"), "device": r.get("US_Machine")}


class FUSEPDataset:
    """Bounding-box annotations -> coarse masks / detection targets."""

    def __init__(self, root: str | Path, size: int = 256):
        import json
        self.root, self.size = Path(root), size
        self.items = sorted(self.root.rglob("*.json"))
        self._json = json

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        meta = self._json.loads(self.items[i].read_text())
        img_path = next(self.items[i].parent.glob(self.items[i].stem + ".*[gG]"))
        img = Image.open(img_path).convert("L")
        boxes = meta.get("annotations", meta.get("shapes", []))
        canvas = Image.new("L", img.size, 0)
        dr = ImageDraw.Draw(canvas)
        for b in boxes:
            pts = b.get("points") or b.get("bbox")
            if pts and len(pts) >= 2:
                flat = np.asarray(pts, float).reshape(-1, 2)
                dr.rectangle([*flat.min(0), *flat.max(0)], fill=255)
        st, m = standardize_with_mask(np.asarray(img, np.float32) / 255.0, np.asarray(canvas) > 0, self.size)
        return st.image, m, {"file": img_path.name}


class PlacentaMaskDataset:
    def __init__(self, root: str | Path, size: int = 256):
        self.root, self.size = Path(root), size
        self.items = sorted((self.root / "images").glob("*.png"))

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        p = self.items[i]
        img = np.asarray(Image.open(p).convert("L"), np.float32) / 255.0
        mask = np.asarray(Image.open(self.root / "masks" / p.name).convert("L")) > 127
        st, m = standardize_with_mask(img, mask, self.size)
        return st.image, m, {"file": p.name, "quality": st.quality}


class PairedStudyDataset:
    """CSV columns: scan_id, image_path, <clinical columns...>, placental_malaria (0/1), site."""

    def __init__(self, csv_path: str | Path, size: int = 256):
        self.csv_path, self.size = Path(csv_path), size
        with open(csv_path, newline="") as f:
            self.rows = list(csv.DictReader(f))

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        r = self.rows[i]
        img = Image.open(self.csv_path.parent / r["image_path"])
        st = standardize(img, self.size)
        return st, r, int(r["placental_malaria"])
