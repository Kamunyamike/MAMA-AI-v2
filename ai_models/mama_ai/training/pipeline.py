"""End-to-end experiment pipeline (synthetic by default).

Stages
  1. cohort      generate / load paired cases; split train/val/test + shifted-site test
  2. standardise every image through the serving Standardisation Layer
  3. segment     train PlacentaUNet (Dice+BCE) -> predicted masks for ALL splits
                 (biomarkers are computed from *predicted* masks to avoid train/serve skew)
  4. biomarkers  thickness/heterogeneity/calcification/lesion z-scores
  5. tabular     LightGBM on clinical only, and on clinical + biomarkers (isotonic-calibrated on val)
  6. fusion      GatedFusionNet on placenta ROI crops + standardised tabular vector
  7. evaluate    reference vs tabular vs tabular+bio vs fusion on in-distribution and shifted test
  8. export      artefacts + metrics.json + model_card.json into `out_dir`
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass, asdict
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

from ..data.datasets import roi_crop, standardize_with_mask
from ..data.features import ALL_FEATURES, CLINICAL_FEATURES, Standardizer, feature_vector
from ..data.synthetic import generate_cohort
from ..evaluation.metrics import binary_report, dice, hd95, iou, subgroup_report
from ..models import reference
from ..models.networks import GatedFusionNet, PlacentaUNet, build_image_encoder, dice_bce_loss
from ..models.tabular import CalibratedTabularModel
from ..preprocessing.biomarkers import extract_biomarkers


@dataclass
class ExperimentConfig:
    n_train: int = 1200
    n_val: int = 300
    n_test: int = 400
    n_shift: int = 300
    image_size: int = 128
    roi_size: int = 96
    seg_epochs: int = 6
    seg_base: int = 16
    fusion_epochs: int = 12
    backbone: str = "small_cnn"
    pretrained: bool = False
    batch_size: int = 32
    lr: float = 2e-3
    seed: int = 2026
    out_dir: str = "artifacts/synthetic_run"
    num_threads: int = 2


def _log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def _prepare(cases, size):
    imgs, gts, quals, sectors = [], [], [], []
    for c in cases:
        st, m = standardize_with_mask(c.image, c.mask, size)
        imgs.append(st.image); gts.append(m); quals.append(st.quality); sectors.append(st.sector_mask)
    return np.stack(imgs), np.stack(gts), np.asarray(quals, np.float32), np.stack(sectors)


def train_segmentation(Xtr, Ytr, Xva, Yva, cfg: ExperimentConfig, device="cpu"):
    net = PlacentaUNet(base=cfg.seg_base).to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=cfg.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, cfg.seg_epochs)
    Xt = torch.from_numpy(Xtr[:, None]); Yt = torch.from_numpy(Ytr[:, None].astype(np.float32))
    best, best_state = -1, None
    for ep in range(cfg.seg_epochs):
        net.train()
        perm = torch.randperm(len(Xt))
        for i in range(0, len(Xt), cfg.batch_size):
            idx = perm[i:i + cfg.batch_size]
            x, y = Xt[idx].to(device), Yt[idx].to(device)
            if torch.rand(1) < 0.5:  # augmentation: horizontal flip + gain jitter
                x, y = x.flip(-1), y.flip(-1)
            x = (x * (0.85 + 0.3 * torch.rand(len(x), 1, 1, 1))).clamp(0, 1)
            loss = dice_bce_loss(net(x), y)
            opt.zero_grad(); loss.backward(); opt.step()
        sched.step()
        pred = predict_masks(net, Xva, device)
        d = float(np.mean([dice(p, g) for p, g in zip(pred, Yva)]))
        _log(f"seg epoch {ep + 1}/{cfg.seg_epochs} loss={loss.item():.3f} val_dice={d:.3f}")
        if d > best:
            best, best_state = d, {k: v.clone() for k, v in net.state_dict().items()}
    net.load_state_dict(best_state)
    return net, best


@torch.no_grad()
def predict_masks(net, X, device="cpu", bs=64):
    net.eval()
    out = []
    for i in range(0, len(X), bs):
        out.append((torch.sigmoid(net(torch.from_numpy(X[i:i + bs, None]).to(device))) > 0.5).cpu().numpy()[:, 0])
    return np.concatenate(out)


def compute_biomarkers(cases, imgs, masks, sectors, quals):
    bios, feats = [], []
    for c, im, m, s, q in zip(cases, imgs, masks, sectors, quals):
        b = extract_biomarkers(im, m, s, c.clinical.gestational_age_weeks, c.phenotype.depth_cm)
        bios.append(b)
        feats.append(feature_vector(c.clinical.to_dict(), b, q))
    return bios, np.stack(feats)


def train_fusion(R_tr, T_tr, Q_tr, y_tr, R_va, T_va, Q_va, y_va, cfg, device="cpu"):
    enc = build_image_encoder(cfg.backbone, cfg.pretrained)
    net = GatedFusionNet(enc, T_tr.shape[1], n_aux=0).to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=cfg.lr, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, cfg.fusion_epochs)
    pos_w = torch.tensor([(1 - y_tr.mean()) / max(y_tr.mean(), 1e-3)], device=device)
    R, T, Q, Y = (torch.from_numpy(a) for a in (R_tr[:, None], T_tr, Q_tr[:, None], y_tr.astype(np.float32)))
    best, best_state = -1, None
    from sklearn.metrics import roc_auc_score
    for ep in range(cfg.fusion_epochs):
        net.train()
        perm = torch.randperm(len(R))
        for i in range(0, len(R), cfg.batch_size):
            idx = perm[i:i + cfg.batch_size]
            r = R[idx].to(device)
            if torch.rand(1) < 0.5:
                r = r.flip(-1)
            out = net(r, T[idx].to(device), Q[idx].to(device))
            loss = F.binary_cross_entropy_with_logits(out["pm_logit"], Y[idx].to(device), pos_weight=pos_w)
            opt.zero_grad(); loss.backward(); opt.step()
        sched.step()
        p = fusion_predict(net, R_va, T_va, Q_va, device)
        auc = roc_auc_score(y_va, p)
        _log(f"fusion epoch {ep + 1}/{cfg.fusion_epochs} loss={loss.item():.3f} val_auroc={auc:.3f}")
        if auc > best:
            best, best_state = auc, {k: v.clone() for k, v in net.state_dict().items()}
    net.load_state_dict(best_state)
    return net, best


@torch.no_grad()
def fusion_predict(net, R, T, Q, device="cpu", bs=128, return_gate=False):
    net.eval()
    ps, gs = [], []
    for i in range(0, len(R), bs):
        out = net(torch.from_numpy(R[i:i + bs, None]).to(device), torch.from_numpy(T[i:i + bs]).to(device),
                  torch.from_numpy(Q[i:i + bs, None]).to(device), return_gate=True)
        ps.append(torch.sigmoid(out["pm_logit"]).cpu().numpy()); gs.append(out["gate"].cpu().numpy())
    return (np.concatenate(ps), np.concatenate(gs)) if return_gate else np.concatenate(ps)


def run_experiment(cfg: ExperimentConfig) -> dict:
    torch.manual_seed(cfg.seed); np.random.seed(cfg.seed)
    torch.set_num_threads(cfg.num_threads)
    out = Path(cfg.out_dir); out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    _log("1/8 generating synthetic cohort")
    splits = {
        "train": generate_cohort(cfg.n_train, seed=cfg.seed, image_size=cfg.image_size * 2),
        "val": generate_cohort(cfg.n_val, seed=cfg.seed + 1, image_size=cfg.image_size * 2),
        "test": generate_cohort(cfg.n_test, seed=cfg.seed + 2, image_size=cfg.image_size * 2),
        "shift": generate_cohort(cfg.n_shift, seed=cfg.seed + 3, image_size=cfg.image_size * 2, site_shift=1.0),
    }
    _log("2/8 standardising images")
    data = {k: _prepare(v, cfg.image_size) for k, v in splits.items()}
    y = {k: np.array([c.placental_malaria for c in v]) for k, v in splits.items()}

    _log("3/8 training placenta segmentation U-Net")
    seg, seg_val = train_segmentation(data["train"][0], data["train"][1], data["val"][0], data["val"][1], cfg)
    masks = {k: predict_masks(seg, data[k][0]) for k in splits}
    seg_metrics = {}
    for k in ("test", "shift"):
        gt = data[k][1]
        seg_metrics[k] = {"dice": float(np.mean([dice(p, g) for p, g in zip(masks[k], gt)])),
                          "iou": float(np.mean([iou(p, g) for p, g in zip(masks[k], gt)])),
                          "hd95_px": float(np.nanmean([hd95(p, g) for p, g in zip(masks[k][:100], gt[:100])]))}
    _log(f"   segmentation: {seg_metrics}")

    _log("4/8 extracting biomarkers from predicted masks")
    bios, X = {}, {}
    for k in splits:
        imgs, _, quals, sectors = data[k]
        bios[k], X[k] = compute_biomarkers(splits[k], imgs, masks[k], sectors, quals)
    n_clin = len(CLINICAL_FEATURES)

    _log("5/8 training tabular branch (LightGBM)")
    tab_clin = CalibratedTabularModel("lightgbm", CLINICAL_FEATURES).fit(
        X["train"][:, :n_clin], y["train"], X["val"][:, :n_clin], y["val"])
    tab_full = CalibratedTabularModel("lightgbm", ALL_FEATURES).fit(X["train"], y["train"], X["val"], y["val"])

    _log("6/8 training gated fusion network")
    scaler = Standardizer().fit(X["train"])
    T = {k: scaler.transform(X[k]) for k in splits}
    R = {k: np.stack([roi_crop(im, m, cfg.roi_size) for im, m in zip(data[k][0], masks[k])]) for k in splits}
    Q = {k: data[k][2] for k in splits}
    fusion, fus_val = train_fusion(R["train"], T["train"], Q["train"], y["train"],
                                   R["val"], T["val"], Q["val"], y["val"], cfg)

    _log("7/8 evaluating")
    results = {"segmentation": seg_metrics, "classification": {}}
    for k in ("test", "shift"):
        preds = {
            "reference_logistic": np.array([reference.predict(c.clinical.to_dict(), b, q)["probability"]
                                            for c, b, q in zip(splits[k], bios[k], Q[k])]),
            "lightgbm_clinical": tab_clin.predict_proba(X[k][:, :n_clin]),
            "lightgbm_clinical_biomarkers": tab_full.predict_proba(X[k]),
        }
        p_f, gates = fusion_predict(fusion, R[k], T[k], Q[k], return_gate=True)
        preds["gated_fusion"] = p_f
        results["classification"][k] = {m: binary_report(y[k], p, n_boot=100) for m, p in preds.items()}
        results["classification"][k]["gated_fusion"]["mean_image_gate"] = float(gates.mean())
        groups = {"primigravida": X[k][:, CLINICAL_FEATURES.index("primigravida")].astype(int),
                  "age_under_20": X[k][:, CLINICAL_FEATURES.index("age_under_20")].astype(int),
                  "hiv_positive": X[k][:, CLINICAL_FEATURES.index("hiv_positive")].astype(int)}
        results.setdefault("subgroups", {})[k] = subgroup_report(y[k], p_f, groups)

    _log("8/8 exporting artefacts")
    torch.save(seg.state_dict(), out / "placenta_unet.pt")
    torch.save(fusion.state_dict(), out / "gated_fusion.pt")
    tab_full.save(out / "lightgbm_full.joblib")
    tab_clin.save(out / "lightgbm_clinical.joblib")
    (out / "scaler.json").write_text(json.dumps(scaler.to_dict()))
    card = {
        "model_name": "mama-ai-gated-fusion", "version": f"0.1.0-synthetic-{cfg.seed}",
        "data": "SYNTHETIC ONLY - generated by mama_ai.data.synthetic. Not valid for clinical use.",
        "config": asdict(cfg), "features": ALL_FEATURES,
        "intended_use": "Research prototype; software and methodology validation.",
        "seg_val_dice": seg_val, "fusion_val_auroc": fus_val, "runtime_s": round(time.time() - t0, 1),
    }
    (out / "model_card.json").write_text(json.dumps(card, indent=2))
    (out / "metrics.json").write_text(json.dumps(results, indent=2))
    _log(f"done in {time.time() - t0:.0f}s -> {out}")
    return results


def summary_table(results: dict) -> str:
    lines = ["| split | model | AUROC (95% CI) | AUPRC | Brier | ECE | Sens@Spec80 | Spec@Sens90 |",
             "|---|---|---|---|---|---|---|---|"]
    for split, models in results["classification"].items():
        for m, r in models.items():
            ci = r.get("auroc_ci95", [float("nan")] * 2)
            lines.append(f"| {split} | {m} | {r['auroc']:.3f} ({ci[0]:.3f}-{ci[1]:.3f}) | {r['auprc']:.3f} | "
                         f"{r['brier']:.3f} | {r['ece']:.3f} | {r['sens_at_spec80']:.3f} | {r['spec_at_sens90']:.3f} |")
    return "\n".join(lines)
