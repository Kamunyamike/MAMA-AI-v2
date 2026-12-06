"""Grad-CAM for the image branch of GatedFusionNet.

Highlights which placental regions drove the image embedding toward a higher
risk logit. Used in the AI Results dashboard and for error analysis
("is the model looking at the placenta or at the fetal skull / sector edge?").
"""
from __future__ import annotations

import numpy as np
import torch
import torch.nn.functional as F


def _last_conv(module: torch.nn.Module) -> torch.nn.Module:
    last = None
    for m in module.modules():
        if isinstance(m, torch.nn.Conv2d):
            last = m
    if last is None:
        raise ValueError("no Conv2d layer found (ViT backbones need attention rollout instead)")
    return last


def gradcam(fusion_net, roi: np.ndarray, tab: np.ndarray, quality: float = 1.0) -> np.ndarray:
    fusion_net.eval()
    layer = _last_conv(fusion_net.image_encoder)
    acts, grads = {}, {}
    h1 = layer.register_forward_hook(lambda m, i, o: acts.__setitem__("a", o))
    h2 = layer.register_full_backward_hook(lambda m, gi, go: grads.__setitem__("g", go[0]))
    try:
        x = torch.from_numpy(roi[None, None].astype(np.float32)).requires_grad_(True)
        out = fusion_net(x, torch.from_numpy(tab[None].astype(np.float32)), torch.tensor([[quality]]))
        fusion_net.zero_grad()
        out["pm_logit"].sum().backward()
        a, g = acts["a"], grads["g"]
        w = g.mean((2, 3), keepdim=True)
        cam = F.relu((w * a).sum(1, keepdim=True))
        cam = F.interpolate(cam, size=roi.shape, mode="bilinear", align_corners=False)[0, 0].detach().numpy()
        return cam / (cam.max() + 1e-8)
    finally:
        h1.remove(); h2.remove()
