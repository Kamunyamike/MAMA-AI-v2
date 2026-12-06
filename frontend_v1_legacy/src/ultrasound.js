/* ============================================================================
 * Virtual Ultrasound Scanner - procedural convex-probe B-mode renderer.
 * Port of ai_models/mama_ai/data/synthetic.py (same anatomy model) tuned for
 * real-time display: the static anatomy is computed once per probe pose /
 * depth; each frame only re-samples speckle, gain and time-gain compensation.
 * SYNTHETIC IMAGES - for workflow simulation only.
 * ========================================================================== */
const US = (() => {
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function gauss(r) { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  function boxBlur(src, w, h, rad) {
    if (rad < 1) return src;
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), d = 2 * rad + 1;
    for (let y = 0; y < h; y++) {
      let acc = 0; const o = y * w;
      for (let x = -rad; x <= rad; x++) acc += src[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[o + x] = acc / d;
        acc += src[o + Math.min(w - 1, x + rad + 1)] - src[o + Math.max(0, x - rad)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -rad; y <= rad; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / d;
        acc += tmp[Math.min(h - 1, y + rad + 1) * w + x] - tmp[Math.max(0, y - rad) * w + x];
      }
    }
    return out;
  }
  function smoothNoise(r, w, h, rad) {
    let a = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = gauss(r);
    a = boxBlur(boxBlur(a, w, h, rad), w, h, rad);
    let m = 0, s = 0; for (const v of a) { m += v; } m /= a.length;
    for (const v of a) s += (v - m) ** 2; s = Math.sqrt(s / a.length) + 1e-8;
    for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) / s;
    return a;
  }
  function quantile(arr, q) { const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]; }

  /** Build static anatomy for a phenotype + probe pose.
   *  ph: {ga, thickness_mm, heterogeneity, calcification_density, lesion_burden, seed}
   *  pose: {lateral (-1..1), depth_cm} */
  function buildAnatomy(ph, pose, N) {
    const r = rng(ph.seed * 7919 + 17), W = N, H = N;
    const apexY = -0.18 * H, apexX = W / 2, r0 = 0.20 * H, r1 = 1.15 * H, half = 34 * Math.PI / 180;
    const depthCm = pose.depth_cm || 16, pxPerMm = (r1 - r0) / (depthCm * 10);
    const lat = (pose.lateral || 0) * 1.0;               // probe slides -> anatomy rotates in the sector
    const ph6 = Array.from({ length: 6 }, () => r() * 6.28);
    const tex = smoothNoise(r, W, H, Math.max(1, Math.round(N / 200)));
    const het = smoothNoise(r, W, H, Math.round(N / 45));
    const blob = smoothNoise(r, W, H, Math.round(N / 52));
    const base = new Float32Array(W * H), sector = new Uint8Array(W * H), placenta = new Uint8Array(W * H), depthF = new Float32Array(W * H);
    const thickFrac = ph.thickness_mm * pxPerMm / (r1 - r0);
    // placenta has finite lateral extent: centred slightly right of midline, ~0.95 rad wide
    const pc = 0.12, pw = 0.62;
    let maxBot = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, dy = y - apexY, dx = x - apexX;
      const rr = Math.sqrt(dx * dx + dy * dy), th = Math.atan2(dx, dy);
      const inS = rr >= r0 && rr <= r1 && Math.abs(th) <= half; sector[i] = inS ? 1 : 0;
      const d = Math.min(1, Math.max(0, (rr - r0) / (r1 - r0))); depthF[i] = d;
      if (!inS) continue;
      const tw = th + lat;
      const fat = 0.09 + 0.01 * Math.sin(3 * tw + ph6[0]), muscle = 0.15 + 0.012 * Math.sin(4 * tw + ph6[1]);
      const myo = 0.20 + 0.012 * Math.sin(3.5 * tw + ph6[2]);
      const edgeFade = Math.max(0, Math.min(1, (pw - Math.abs(tw - pc)) / 0.12));
      const bot = myo + thickFrac * edgeFade * (1 + 0.12 * Math.sin(2.2 * tw + ph6[3]));
      if (bot > maxBot && edgeFade > 0.5) maxBot = bot;
      let v = 0;
      if (d < 0.03) v = 0.6; else if (d < fat) v = 0.30; else if (d < muscle) v = 0.50; else if (d < myo) v = 0.40;
      v += 0.35 * Math.exp(-(((d - myo) / 0.006) ** 2));
      const inP = d >= myo && d < bot && edgeFade > 0.02;
      if (inP) {
        placenta[i] = 1;
        v = 0.50 + 0.07 * tex[i] + ph.heterogeneity * 0.22 * het[i];
      } else if (d >= myo) {
        v = 0.025; // amniotic fluid (or uterine cavity beyond placental edge)
      }
      v += 0.45 * Math.exp(-(((d - (myo + thickFrac * edgeFade)) / 0.005) ** 2)) * (edgeFade > 0.02 ? 1 : 0.4);
      base[i] = v;
    }
    // lakes / lesions
    if (ph.lesion_burden > 0.002) {
      const vals = []; for (let i = 0; i < base.length; i++) if (placenta[i]) vals.push(blob[i]);
      if (vals.length) {
        const thr = quantile(vals, 1 - Math.min(0.35, ph.lesion_burden));
        for (let i = 0; i < base.length; i++) if (placenta[i] && blob[i] > thr) base[i] = 0.16 + 0.05 * tex[i];
      }
    }
    // calcifications
    let area = 0; const pix = []; for (let i = 0; i < base.length; i++) if (placenta[i]) { area++; if ((i & 3) === 0) pix.push(i); }
    const areaCm2 = area / ((pxPerMm * 10) ** 2);
    const lam = Math.max(0, ph.calcification_density * areaCm2);
    let n = 0; { let L = Math.exp(-lam), k = 0, p = 1; do { k++; p *= r(); } while (p > L && k < 500); n = k - 1; }
    const rad = Math.max(1, Math.round(N / 200));
    for (let c = 0; c < n && pix.length; c++) {
      const i = pix[Math.floor(r() * pix.length)], cx = i % W, cy = (i / W) | 0;
      for (let oy = -rad; oy <= rad; oy++) for (let ox = -rad; ox <= rad; ox++) {
        const j = (cy + oy) * W + cx + ox; if (j >= 0 && j < base.length) base[j] += 0.9 * Math.exp(-(ox * ox + oy * oy) / (rad * rad + 0.5));
      }
    }
    // fetal head in the fluid
    const cy = apexY + r0 + (r1 - r0) * Math.min(0.92, maxBot + 0.30), cx = W / 2 + (r() - 0.5) * 0.24 * W - lat * 0.6 * W;
    const a = 0.17 * W, b = 0.13 * W;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (!sector[i] || placenta[i] || depthF[i] < 0.2) continue;
      const e = ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2;
      if (e < 1.6) base[i] += 0.75 * Math.exp(-(((e - 1) / 0.07) ** 2)) + (e < 0.95 ? 0.10 : 0) + (e < 0.9 ? 0.3 * Math.exp(-(((x - cx) / (N / 210)) ** 2)) : 0);
    }
    return { N, base, sector, placenta, depthF, half, apexX, apexY, r0, r1, depthCm, pxPerMm };
  }

  function makeSpeckleBank(N, count = 4, seed = 99) {
    const r = rng(seed), bank = [];
    for (let k = 0; k < count; k++) {
      const a = new Float32Array(N * N);
      for (let i = 0; i < a.length; i++) { const u = Math.max(1e-9, r()); a[i] = 0.8 * Math.sqrt(-2 * Math.log(u)); }
      // laterally elongated speckle: blur x more than y
      const t = boxBlur(a, N, N, 1);
      bank.push(t);
    }
    return bank;
  }

  /** Render one frame. settings: {gain 0.4..1.8, tgc [near, mid, far] 0.5..1.5, frame} -> Float32 image */
  function renderFrame(anat, bank, settings, out) {
    const { N, base, sector, depthF } = anat;
    const sp = bank[settings.frame % bank.length];
    const shift = (settings.frame * 131) % (N * N);
    const g = settings.gain ?? 1, [t0, t1, t2] = settings.tgc || [1, 1, 1];
    const img = out || new Float32Array(N * N);
    let seed = settings.frame * 2654435761 >>> 0;
    for (let i = 0; i < img.length; i++) {
      if (!sector[i]) { img[i] = 0; continue; }
      const d = depthF[i];
      const tg = d < 0.5 ? t0 + (t1 - t0) * (d / 0.5) : t1 + (t2 - t1) * ((d - 0.5) / 0.5);
      const att = Math.exp(-1.25 * d) * (1 + 0.9 * d);
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = ((seed / 4294967296) - 0.5) * 0.05;
      let v = base[i] * (0.15 + sp[(i + shift) % sp.length]) * att * g * tg + noise;
      v = Math.max(0, v / 1.15);
      img[i] = Math.min(1, Math.pow(v, 0.85));
    }
    return img;
  }

  function toImageData(ctx, img, N) {
    const id = ctx.createImageData(N, N), p = id.data;
    for (let i = 0; i < img.length; i++) {
      const v = Math.min(255, img[i] * 255) | 0;
      p[4 * i] = v; p[4 * i + 1] = v; p[4 * i + 2] = Math.min(255, v * 1.03 + 2) | 0; p[4 * i + 3] = 255;
    }
    return id;
  }

  function drawOverlay(ctx, anat, info) {
    const N = anat.N, s = N / 512;
    ctx.save();
    ctx.fillStyle = "#cfe7e4"; ctx.font = `${Math.round(13 * s)}px "IBM Plex Mono", monospace`;
    ctx.fillText(info.device || "Virtual C5-2 Convex", 10 * s, 18 * s);
    ctx.fillText(`OB/GYN  ${info.depth_cm.toFixed(0)} cm  G ${Math.round(info.gain * 50)}%`, 10 * s, 34 * s);
    ctx.fillText(`MI 0.8  TIs 0.3  ${info.fps ? info.fps.toFixed(0) + " fps" : ""}`, 10 * s, 50 * s);
    ctx.textAlign = "right"; ctx.fillText(info.stamp || "", N - 10 * s, 18 * s);
    ctx.fillText(info.patient || "", N - 10 * s, 34 * s);
    if (info.frozen) { ctx.fillStyle = "#e6a94c"; ctx.fillText("FROZEN", N - 10 * s, 50 * s); }
    // depth scale (cm ticks)
    ctx.textAlign = "left"; ctx.strokeStyle = "#8fb5b2"; ctx.fillStyle = "#8fb5b2";
    const x = N - 14 * s, top = anat.apexY + anat.r0, span = anat.r1 - anat.r0;
    for (let cm = 0; cm <= info.depth_cm; cm++) {
      const y = top + span * cm / info.depth_cm; if (y > N - 2) break;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (cm % 5 === 0 ? 10 : 5) * s, y); ctx.stroke();
      if (cm % 5 === 0 && cm) ctx.fillText(String(cm), x - 16 * s, y + 4 * s);
    }
    // focal zone marker
    const fy = top + span * 0.35; ctx.fillStyle = "#4fb3b0";
    ctx.beginPath(); ctx.moveTo(x - 4 * s, fy); ctx.lineTo(x - 12 * s, fy - 5 * s); ctx.lineTo(x - 12 * s, fy + 5 * s); ctx.fill();
    // probe orientation marker
    ctx.fillStyle = "#4fb3b0"; ctx.beginPath(); ctx.arc(anat.apexX - anat.r0 * 0.75, 14 * s + anat.apexY + anat.r0 * 0.2, 4 * s, 0, 7); ctx.fill();
    ctx.restore();
  }

  /** Library of example "ultrasound images" (phenotypes) users can select. */
  const LIBRARY = [
    { id: "normal-24", name: "Normal anterior placenta", ga: 24, note: "Homogeneous echotexture, thickness ~ GA", ph: { thickness_mm: 24, heterogeneity: 0.25, calcification_density: 0.15, lesion_burden: 0.01, seed: 101 } },
    { id: "normal-34", name: "Normal, late 3rd trimester", ga: 34, note: "Some physiological calcification", ph: { thickness_mm: 33, heterogeneity: 0.32, calcification_density: 0.5, lesion_burden: 0.02, seed: 102 } },
    { id: "thick-het-29", name: "Thickened, heterogeneous", ga: 29, note: "Pattern reported with placental infection", ph: { thickness_mm: 41, heterogeneity: 0.72, calcification_density: 1.2, lesion_burden: 0.11, seed: 103 } },
    { id: "lakes-31", name: "Hypoechoic lakes", ga: 31, note: "Multiple intervillous lakes", ph: { thickness_mm: 36, heterogeneity: 0.55, calcification_density: 0.6, lesion_burden: 0.17, seed: 104 } },
    { id: "calcified-33", name: "Early heavy calcification", ga: 33, note: "Premature placental ageing pattern", ph: { thickness_mm: 30, heterogeneity: 0.45, calcification_density: 1.8, lesion_burden: 0.04, seed: 105 } },
    { id: "thin-36", name: "Thin placenta", ga: 36, note: "Thickness well below GA in mm", ph: { thickness_mm: 21, heterogeneity: 0.30, calcification_density: 0.4, lesion_burden: 0.02, seed: 106 } },
  ];

  return { rng, gauss, boxBlur, smoothNoise, quantile, buildAnatomy, makeSpeckleBank, renderFrame, toImageData, drawOverlay, LIBRARY };
})();
