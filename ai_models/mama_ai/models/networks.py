"""Neural network components of the MAMA-AI multimodal architecture.

  PlacentaUNet        - placenta segmentation -> ROI + biomarkers
  build_image_encoder - EfficientNet-B0 (default) / ConvNeXt-T / ResNet50 /
                        DenseNet121 / ViT-B/16 feature extractors (torchvision)
  TabularEncoder      - MLP over standardised clinical + biomarker features
  GatedFusionNet      - quality-aware gated intermediate fusion -> risk logits
"""
from __future__ import annotations

import torch
import torch.nn as nn
import torch.nn.functional as F


# --------------------------------------------------------------------------- #
# Segmentation
# --------------------------------------------------------------------------- #
class _DoubleConv(nn.Sequential):
    def __init__(self, cin, cout, p_drop=0.0):
        super().__init__(
            nn.Conv2d(cin, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
            nn.Dropout2d(p_drop) if p_drop else nn.Identity(),
            nn.Conv2d(cout, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
        )


class PlacentaUNet(nn.Module):
    """Compact U-Net (≈1.9M params at base=16) suitable for edge/mobile export."""

    def __init__(self, in_ch: int = 1, n_classes: int = 1, base: int = 16, depth: int = 4, p_drop: float = 0.1):
        super().__init__()
        chs = [base * 2 ** i for i in range(depth + 1)]
        self.downs = nn.ModuleList([_DoubleConv(in_ch, chs[0])] +
                                   [_DoubleConv(chs[i], chs[i + 1], p_drop if i >= depth - 2 else 0)
                                    for i in range(depth)])
        self.ups = nn.ModuleList([nn.ConvTranspose2d(chs[i + 1], chs[i], 2, stride=2) for i in reversed(range(depth))])
        self.up_convs = nn.ModuleList([_DoubleConv(chs[i] * 2, chs[i]) for i in reversed(range(depth))])
        self.head = nn.Conv2d(chs[0], n_classes, 1)

    def forward(self, x):
        skips = []
        for i, d in enumerate(self.downs):
            x = d(x if i == 0 else F.max_pool2d(x, 2))
            skips.append(x)
        x = skips.pop()
        for up, conv in zip(self.ups, self.up_convs):
            x = up(x)
            s = skips.pop()
            if x.shape[-2:] != s.shape[-2:]:
                x = F.interpolate(x, size=s.shape[-2:], mode="bilinear", align_corners=False)
            x = conv(torch.cat([x, s], 1))
        return self.head(x)


def dice_bce_loss(logits, target, w_dice: float = 0.5):
    bce = F.binary_cross_entropy_with_logits(logits, target)
    p = torch.sigmoid(logits)
    inter = (p * target).sum((1, 2, 3))
    dice = 1 - (2 * inter + 1) / (p.sum((1, 2, 3)) + target.sum((1, 2, 3)) + 1)
    return (1 - w_dice) * bce + w_dice * dice.mean()


# --------------------------------------------------------------------------- #
# Image encoders
# --------------------------------------------------------------------------- #
BACKBONES = ("efficientnet_b0", "convnext_tiny", "resnet50", "densenet121", "vit_b_16", "small_cnn")


class SmallCNN(nn.Module):
    """Tiny CNN for CPU smoke tests and very-low-power devices."""

    def __init__(self, out_dim=128):
        super().__init__()
        c = [1, 16, 32, 64, 128]
        layers = []
        for a, b in zip(c[:-1], c[1:]):
            layers += [nn.Conv2d(a, b, 3, padding=1, bias=False), nn.BatchNorm2d(b), nn.ReLU(inplace=True), nn.MaxPool2d(2)]
        self.features = nn.Sequential(*layers)
        self.out_dim = c[-1]

    def forward(self, x):
        return F.adaptive_avg_pool2d(self.features(x), 1).flatten(1)


class _TorchvisionEncoder(nn.Module):
    def __init__(self, name: str, pretrained: bool):
        super().__init__()
        import torchvision.models as tvm
        weights = "DEFAULT" if pretrained else None
        m = getattr(tvm, name)(weights=weights)
        if name.startswith("efficientnet"):
            self.out_dim = m.classifier[-1].in_features
            m.classifier = nn.Identity()
        elif name.startswith("convnext"):
            self.out_dim = m.classifier[-1].in_features
            m.classifier[-1] = nn.Identity()
        elif name.startswith("resnet"):
            self.out_dim = m.fc.in_features
            m.fc = nn.Identity()
        elif name.startswith("densenet"):
            self.out_dim = m.classifier.in_features
            m.classifier = nn.Identity()
        elif name.startswith("vit"):
            self.out_dim = m.heads.head.in_features
            m.heads = nn.Identity()
        self.net = m
        self.name = name

    def forward(self, x):
        if x.shape[1] == 1:
            x = x.repeat(1, 3, 1, 1)
        if self.name.startswith("vit") and x.shape[-1] != 224:
            x = F.interpolate(x, size=(224, 224), mode="bilinear", align_corners=False)
        return self.net(x)


def build_image_encoder(name: str = "efficientnet_b0", pretrained: bool = False) -> nn.Module:
    if name not in BACKBONES:
        raise ValueError(f"unknown backbone {name}; choose from {BACKBONES}")
    if name == "small_cnn":
        return SmallCNN()
    return _TorchvisionEncoder(name, pretrained)


# --------------------------------------------------------------------------- #
# Fusion
# --------------------------------------------------------------------------- #
class TabularEncoder(nn.Module):
    def __init__(self, in_dim: int, hidden: int = 64, out_dim: int = 64, p_drop: float = 0.2):
        super().__init__()
        self.net = nn.Sequential(nn.Linear(in_dim, hidden), nn.LayerNorm(hidden), nn.GELU(), nn.Dropout(p_drop),
                                 nn.Linear(hidden, out_dim), nn.GELU())
        self.out_dim = out_dim

    def forward(self, x):
        return self.net(x)


class GatedFusionNet(nn.Module):
    """Quality-aware gated intermediate fusion.

    h_img = P_img(E_img(ROI image))           (d)
    h_tab = P_tab(E_tab(clinical ⊕ biomarkers))  (d)
    g     = σ(W_g [h_img ; h_tab ; q])  ⊙  q      element-wise gate, scaled by image quality q
    h     = g ⊙ h_img + (1 − g) ⊙ h_tab
    out   = heads(h)  -> {placental_malaria, fgr_risk} logits

    Modality dropout during training (randomly zeroing q) teaches the model to
    fall back gracefully on clinical data when an image is missing/poor.
    """

    def __init__(self, image_encoder: nn.Module, tab_dim: int, d: int = 64, n_aux: int = 1,
                 modality_dropout: float = 0.15):
        super().__init__()
        self.image_encoder = image_encoder
        self.tab_encoder = TabularEncoder(tab_dim, out_dim=d)
        self.p_img = nn.Sequential(nn.Linear(image_encoder.out_dim, d), nn.GELU(), nn.Dropout(0.2))
        self.gate = nn.Linear(2 * d + 1, d)
        self.head_pm = nn.Linear(d, 1)
        self.head_aux = nn.Linear(d, n_aux) if n_aux else None
        self.modality_dropout = modality_dropout

    def forward(self, image, tab, quality=None, return_gate: bool = False):
        b = tab.shape[0]
        if quality is None:
            quality = torch.ones(b, 1, device=tab.device)
        quality = quality.view(b, 1)
        if self.training and self.modality_dropout:
            keep = (torch.rand(b, 1, device=tab.device) > self.modality_dropout).float()
            quality = quality * keep
        h_img = self.p_img(self.image_encoder(image))
        h_tab = self.tab_encoder(tab)
        g = torch.sigmoid(self.gate(torch.cat([h_img, h_tab, quality], 1))) * quality
        h = g * h_img + (1 - g) * h_tab
        out = {"pm_logit": self.head_pm(h).squeeze(1)}
        if self.head_aux is not None:
            out["aux_logit"] = self.head_aux(h)
        if return_gate:
            out["gate"] = g.mean(1)
        return out
