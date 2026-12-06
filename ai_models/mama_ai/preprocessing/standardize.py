"""Image Standardisation Layer.

Handheld probes (Butterfly iQ, Philips Lumify, Clarius, ...) export frames with
different resolutions, gain, overlays (text, calipers, colour bars) and
sector geometry. This layer converts any incoming frame into a canonical
representation so that downstream models see a consistent input:

  1. decode -> grayscale float32 [0,1]
  2. remove burnt-in annotations (saturated / coloured overlay pixels)
  3. detect the imaging sector (largest non-background region) and crop to it
  4. intensity normalisation (percentile clipping + CLAHE-like equalisation)
  5. speckle-preserving denoise (light median)
  6. resize/letterbox to the model input size
  7. compute an image-quality score (sharpness, contrast, coverage, saturation)

Pure numpy/scipy/Pillow so it also runs in the backend without torch.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from io import BytesIO

import numpy as np
from PIL import Image
from scipy import ndimage as ndi


@dataclass
class StandardizedImage:
    image: np.ndarray                 # float32 (size, size) in [0,1]
    sector_mask: np.ndarray           # bool (size, size)
    quality: float                    # 0..1
    quality_components: dict = field(default_factory=dict)
    original_shape: tuple = ()
    crop_box: tuple = ()
    steps: list = field(default_factory=list)


def load_image(data: bytes | np.ndarray | Image.Image) -> tuple[np.ndarray, np.ndarray | None]:
    """Return (gray float32 [0,1], rgb uint8 or None)."""
    if isinstance(data, np.ndarray):
        arr = data
        if arr.dtype != np.float32:
            arr = arr.astype(np.float32)
            if arr.max() > 1.0:
                arr /= 255.0
        if arr.ndim == 3:
            rgb = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
            return arr.mean(-1).astype(np.float32), rgb
        return arr, None
    img = data if isinstance(data, Image.Image) else Image.open(BytesIO(data))
    rgb = np.asarray(img.convert("RGB"))
    gray = np.asarray(img.convert("L"), dtype=np.float32) / 255.0
    return gray, rgb


def remove_overlays(gray: np.ndarray, rgb: np.ndarray | None) -> np.ndarray:
    """Inpaint coloured annotations and fully-saturated text/caliper marks."""
    out = gray.copy()
    bad = np.zeros_like(gray, bool)
    if rgb is not None:
        r, g, b = [rgb[..., i].astype(np.int16) for i in range(3)]
        chroma = np.max(np.stack([abs(r - g), abs(g - b), abs(r - b)]), 0)
        bad |= chroma > 40                       # coloured overlays / Doppler
    bad |= gray > 0.985                           # burnt-in white text
    if bad.any():
        bad = ndi.binary_dilation(bad, iterations=1)
        med = ndi.median_filter(out, size=5)
        out[bad] = med[bad]
    return out


def detect_sector(gray: np.ndarray, thr: float = 0.02) -> np.ndarray:
    fg = ndi.gaussian_filter(gray, 2) > thr
    fg = ndi.binary_closing(fg, iterations=3)
    fg = ndi.binary_fill_holes(fg)
    lab, n = ndi.label(fg)
    if n == 0:
        return np.ones_like(gray, bool)
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    return lab == (int(np.argmax(sizes)) + 1)


def _equalize(img: np.ndarray, mask: np.ndarray, clip: float = 0.01) -> np.ndarray:
    vals = img[mask]
    if vals.size < 10:
        return img
    lo, hi = np.quantile(vals, [clip, 1 - clip])
    out = np.clip((img - lo) / max(hi - lo, 1e-6), 0, 1)
    # gentle global histogram equalisation blended with the linear stretch
    hist, bins = np.histogram(out[mask], bins=256, range=(0, 1))
    cdf = np.cumsum(hist).astype(np.float32)
    cdf /= cdf[-1]
    eq = np.interp(out, bins[:-1], cdf)
    return (0.6 * out + 0.4 * eq).astype(np.float32)


def quality_score(img: np.ndarray, mask: np.ndarray) -> tuple[float, dict]:
    if mask.sum() < 50:
        return 0.0, {"coverage": 0.0}
    lap = ndi.laplace(ndi.gaussian_filter(img, 1.0))
    sharp = float(np.clip(np.var(lap[mask]) / 2e-4, 0, 1))
    contrast = float(np.clip(img[mask].std() / 0.22, 0, 1))
    coverage = float(np.clip(mask.mean() / 0.35, 0, 1))
    saturation = float((img[mask] > 0.98).mean())
    dark = float((img[mask] < 0.02).mean())
    q = 0.35 * sharp + 0.3 * contrast + 0.25 * coverage + 0.1 * (1 - min(1, 5 * (saturation + max(0, dark - 0.6))))
    return float(np.clip(q, 0, 1)), dict(sharpness=sharp, contrast=contrast, coverage=coverage,
                                         saturation=saturation, dark_fraction=dark)


def _resize(arr: np.ndarray, size: int, order: int = 1) -> np.ndarray:
    h, w = arr.shape
    s = size / max(h, w)
    nh, nw = max(1, round(h * s)), max(1, round(w * s))
    mode = Image.BILINEAR if order == 1 else Image.NEAREST
    small = np.asarray(Image.fromarray((arr * 255).astype(np.uint8) if arr.dtype != bool
                                       else arr.astype(np.uint8) * 255).resize((nw, nh), mode),
                       dtype=np.float32) / 255.0
    out = np.zeros((size, size), np.float32)
    y0, x0 = (size - nh) // 2, (size - nw) // 2
    out[y0:y0 + nh, x0:x0 + nw] = small
    return out


def standardize(data, size: int = 256, denoise: bool = True) -> StandardizedImage:
    steps = []
    gray, rgb = load_image(data)
    steps.append(f"decoded {gray.shape[1]}x{gray.shape[0]}")
    orig_shape = gray.shape
    gray = remove_overlays(gray, rgb)
    steps.append("overlay removal")
    sector = detect_sector(gray)
    ys, xs = np.nonzero(sector)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    gray, sector = gray[y0:y1, x0:x1], sector[y0:y1, x0:x1]
    steps.append(f"sector crop {x1 - x0}x{y1 - y0}")
    gray = _equalize(gray, sector)
    steps.append("intensity normalisation")
    if denoise:
        gray = ndi.median_filter(gray, size=3)
        steps.append("median despeckle 3x3")
    gray = np.where(sector, gray, 0).astype(np.float32)
    img = _resize(gray, size)
    smask = _resize(sector.astype(np.float32), size) > 0.5
    steps.append(f"letterbox {size}x{size}")
    q, comps = quality_score(img, smask)
    steps.append(f"quality {q:.2f}")
    return StandardizedImage(img, smask, q, comps, orig_shape, (int(x0), int(y0), int(x1), int(y1)), steps)
