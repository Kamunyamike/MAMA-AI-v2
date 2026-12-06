/**
 * Virtual Ultrasound Scanner: procedural convex-probe B-mode renderer.
 * TypeScript port of ai_models/mama_ai/data/synthetic.py (same anatomy model), tuned for
 * real-time display: static anatomy is computed once per probe pose / depth; each frame
 * only re-samples speckle, gain and time-gain compensation.
 * SYNTHETIC IMAGES, for workflow simulation only.
 */

export interface Phenotype {
  thickness_mm: number;
  heterogeneity: number;          // 0..1 echotexture irregularity
  calcification_density: number;  // bright foci per cm^2
  lesion_burden: number;          // fraction of placenta that is hypoechoic lakes
  seed: number;
}
export interface Pose { lateral: number; depth_cm: number }
export interface Anatomy {
  N: number; base: Float32Array; sector: Uint8Array; placenta: Uint8Array; depthF: Float32Array;
  half: number; apexX: number; apexY: number; r0: number; r1: number; depthCm: number; pxPerMm: number;
}
export interface FrameSettings { gain?: number; tgc?: [number, number, number]; frame: number }

export function rng(seed: number): () => number { // mulberry32
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function gauss(r: () => number): number {
  let u = 0;
  while (u === 0) u = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

/** Separable box blur (two passes approximate a Gaussian). */
export function boxBlur(src: ArrayLike<number>, w: number, h: number, rad: number): Float32Array {
  const out = new Float32Array(w * h);
  if (rad < 1) { for (let i = 0; i < out.length; i++) out[i] = src[i]; return out; }
  const tmp = new Float32Array(w * h), d = 2 * rad + 1;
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

export function smoothNoise(r: () => number, w: number, h: number, rad: number): Float32Array {
  let a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = gauss(r);
  a = boxBlur(boxBlur(a, w, h, rad), w, h, rad);
  let m = 0; for (const v of a) m += v; m /= a.length;
  let s = 0; for (const v of a) s += (v - m) ** 2; s = Math.sqrt(s / a.length) + 1e-8;
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) / s;
  return a;
}

export function quantile(arr: ArrayLike<number>, q: number): number {
  const s = Float32Array.from(arr as ArrayLike<number>).sort();
  if (!s.length) return 0;
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
}

/** Build static anatomy for a phenotype and probe pose. */
export function buildAnatomy(ph: Phenotype, pose: Pose, N: number): Anatomy {
  const r = rng(ph.seed * 7919 + 17), W = N, H = N;
  const apexY = -0.18 * H, apexX = W / 2, r0 = 0.2 * H, r1 = 1.15 * H, half = (34 * Math.PI) / 180;
  const depthCm = pose.depth_cm || 16, pxPerMm = (r1 - r0) / (depthCm * 10);
  const lat = (pose.lateral || 0) * 1.0;
  const ph6 = Array.from({ length: 6 }, () => r() * 6.28);
  const tex = smoothNoise(r, W, H, Math.max(1, Math.round(N / 200)));
  const het = smoothNoise(r, W, H, Math.round(N / 45));
  const blob = smoothNoise(r, W, H, Math.round(N / 52));
  const base = new Float32Array(W * H), sector = new Uint8Array(W * H), placenta = new Uint8Array(W * H), depthF = new Float32Array(W * H);
  const thickFrac = (ph.thickness_mm * pxPerMm) / (r1 - r0);
  const pc = 0.12, pw = 0.62; // placental lateral centre and half-width (rad)
  let maxBot = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, dy = y - apexY, dx = x - apexX;
    const rr = Math.sqrt(dx * dx + dy * dy), th = Math.atan2(dx, dy);
    const inS = rr >= r0 && rr <= r1 && Math.abs(th) <= half;
    sector[i] = inS ? 1 : 0;
    const d = Math.min(1, Math.max(0, (rr - r0) / (r1 - r0)));
    depthF[i] = d;
    if (!inS) continue;
    const tw = th + lat;
    const fat = 0.09 + 0.01 * Math.sin(3 * tw + ph6[0]), muscle = 0.15 + 0.012 * Math.sin(4 * tw + ph6[1]);
    const myo = 0.2 + 0.012 * Math.sin(3.5 * tw + ph6[2]);
    const edgeFade = Math.max(0, Math.min(1, (pw - Math.abs(tw - pc)) / 0.12));
    const bot = myo + thickFrac * edgeFade * (1 + 0.12 * Math.sin(2.2 * tw + ph6[3]));
    if (bot > maxBot && edgeFade > 0.5) maxBot = bot;
    let v = 0;
    if (d < 0.03) v = 0.6; else if (d < fat) v = 0.3; else if (d < muscle) v = 0.5; else if (d < myo) v = 0.4;
    v += 0.35 * Math.exp(-(((d - myo) / 0.006) ** 2));
    const inP = d >= myo && d < bot && edgeFade > 0.02;
    if (inP) { placenta[i] = 1; v = 0.5 + 0.07 * tex[i] + ph.heterogeneity * 0.22 * het[i]; }
    else if (d >= myo) v = 0.025;
    v += 0.45 * Math.exp(-(((d - (myo + thickFrac * edgeFade)) / 0.005) ** 2)) * (edgeFade > 0.02 ? 1 : 0.4);
    base[i] = v;
  }
  if (ph.lesion_burden > 0.002) {
    const vals: number[] = [];
    for (let i = 0; i < base.length; i++) if (placenta[i]) vals.push(blob[i]);
    if (vals.length) {
      const thr = quantile(vals, 1 - Math.min(0.35, ph.lesion_burden));
      for (let i = 0; i < base.length; i++) if (placenta[i] && blob[i] > thr) base[i] = 0.16 + 0.05 * tex[i];
    }
  }
  let area = 0; const pix: number[] = [];
  for (let i = 0; i < base.length; i++) if (placenta[i]) { area++; if ((i & 3) === 0) pix.push(i); }
  const lam = Math.max(0, ph.calcification_density * (area / (pxPerMm * 10) ** 2));
  let n = 0;
  { const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= r(); } while (p > L && k < 500); n = k - 1; }
  const rad = Math.max(1, Math.round(N / 200));
  for (let c = 0; c < n && pix.length; c++) {
    const i = pix[Math.floor(r() * pix.length)], cx = i % W, cy = (i / W) | 0;
    for (let oy = -rad; oy <= rad; oy++) for (let ox = -rad; ox <= rad; ox++) {
      const j = (cy + oy) * W + cx + ox;
      if (j >= 0 && j < base.length) base[j] += 0.9 * Math.exp(-(ox * ox + oy * oy) / (rad * rad + 0.5));
    }
  }
  const cy = apexY + r0 + (r1 - r0) * Math.min(0.92, maxBot + 0.3), cx = W / 2 + (r() - 0.5) * 0.24 * W - lat * 0.6 * W;
  const a = 0.17 * W, b = 0.13 * W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!sector[i] || placenta[i] || depthF[i] < 0.2) continue;
    const e = ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2;
    if (e < 1.6) base[i] += 0.75 * Math.exp(-(((e - 1) / 0.07) ** 2)) + (e < 0.95 ? 0.1 : 0) + (e < 0.9 ? 0.3 * Math.exp(-(((x - cx) / (N / 210)) ** 2)) : 0);
  }
  return { N, base, sector, placenta, depthF, half, apexX, apexY, r0, r1, depthCm, pxPerMm };
}

export function makeSpeckleBank(N: number, count = 4, seed = 99): Float32Array[] {
  const r = rng(seed), bank: Float32Array[] = [];
  for (let k = 0; k < count; k++) {
    const a = new Float32Array(N * N);
    for (let i = 0; i < a.length; i++) a[i] = 0.8 * Math.sqrt(-2 * Math.log(Math.max(1e-9, r())));
    bank.push(boxBlur(a, N, N, 1));
  }
  return bank;
}

/** Render one frame into `out` (or a new array). */
export function renderFrame(anat: Anatomy, bank: Float32Array[], s: FrameSettings, out?: Float32Array): Float32Array {
  const { N, base, sector, depthF } = anat;
  const sp = bank[s.frame % bank.length], shift = (s.frame * 131) % (N * N);
  const g = s.gain ?? 1, [t0, t1, t2] = s.tgc ?? [1, 1, 1];
  const img = out ?? new Float32Array(N * N);
  let seed = (s.frame * 2654435761) >>> 0;
  for (let i = 0; i < img.length; i++) {
    if (!sector[i]) { img[i] = 0; continue; }
    const d = depthF[i];
    const tg = d < 0.5 ? t0 + (t1 - t0) * (d / 0.5) : t1 + (t2 - t1) * ((d - 0.5) / 0.5);
    const att = Math.exp(-1.25 * d) * (1 + 0.9 * d);
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const noise = (seed / 4294967296 - 0.5) * 0.05;
    const v = Math.max(0, (base[i] * (0.15 + sp[(i + shift) % sp.length]) * att * g * tg + noise) / 1.15);
    img[i] = Math.min(1, Math.pow(v, 0.85));
  }
  return img;
}

export function toImageData(ctx: CanvasRenderingContext2D, img: Float32Array, N: number): ImageData {
  const id = ctx.createImageData(N, N), p = id.data;
  for (let i = 0; i < img.length; i++) {
    const v = Math.min(255, img[i] * 255) | 0;
    p[4 * i] = v; p[4 * i + 1] = v; p[4 * i + 2] = Math.min(255, v * 1.03 + 2) | 0; p[4 * i + 3] = 255;
  }
  return id;
}

export function drawOverlay(ctx: CanvasRenderingContext2D, anat: Anatomy,
  info: { depth_cm: number; gain: number; fps?: number; stamp?: string; patient?: string; frozen?: boolean; device?: string }) {
  const N = anat.N, s = N / 512;
  ctx.save();
  ctx.fillStyle = "#cfe7e4"; ctx.font = `${Math.round(13 * s)}px "IBM Plex Mono", monospace`;
  ctx.fillText(info.device ?? "Virtual C5-2 Convex", 10 * s, 18 * s);
  ctx.fillText(`OB/GYN  ${info.depth_cm.toFixed(0)} cm  G ${Math.round(info.gain * 50)}%`, 10 * s, 34 * s);
  ctx.fillText(`MI 0.8  TIs 0.3  ${info.fps ? info.fps.toFixed(0) + " fps" : ""}`, 10 * s, 50 * s);
  ctx.textAlign = "right";
  ctx.fillText(info.stamp ?? "", N - 10 * s, 18 * s);
  ctx.fillText(info.patient ?? "", N - 10 * s, 34 * s);
  if (info.frozen) { ctx.fillStyle = "#e6a94c"; ctx.fillText("FROZEN", N - 10 * s, 50 * s); }
  ctx.textAlign = "left"; ctx.strokeStyle = "#8fb5b2"; ctx.fillStyle = "#8fb5b2";
  const x = N - 14 * s, y0 = anat.apexY + anat.r0, span = anat.r1 - anat.r0;
  for (let cm = 0; cm <= info.depth_cm; cm++) {
    const y = y0 + (span * cm) / info.depth_cm;
    if (y > N - 2) break;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (cm % 5 === 0 ? 10 : 5) * s, y); ctx.stroke();
    if (cm % 5 === 0 && cm) ctx.fillText(String(cm), x - 16 * s, y + 4 * s);
  }
  const fy = y0 + span * 0.35;
  ctx.fillStyle = "#4fb3b0";
  ctx.beginPath(); ctx.moveTo(x - 4 * s, fy); ctx.lineTo(x - 12 * s, fy - 5 * s); ctx.lineTo(x - 12 * s, fy + 5 * s); ctx.fill();
  ctx.restore();
}

export interface LibraryImage { id: string; name: string; ga: number; note: string; ph: Phenotype }
/** Library of example "ultrasound images" (phenotypes) the user can select in the simulator. */
export const LIBRARY: LibraryImage[] = [
  { id: "normal-24", name: "Normal anterior placenta", ga: 24, note: "Homogeneous echotexture, thickness ~ GA", ph: { thickness_mm: 24, heterogeneity: 0.25, calcification_density: 0.15, lesion_burden: 0.01, seed: 101 } },
  { id: "normal-34", name: "Normal, late third trimester", ga: 34, note: "Some physiological calcification", ph: { thickness_mm: 33, heterogeneity: 0.32, calcification_density: 0.5, lesion_burden: 0.02, seed: 102 } },
  { id: "thick-het-29", name: "Thickened, heterogeneous", ga: 29, note: "Pattern reported with placental infection", ph: { thickness_mm: 41, heterogeneity: 0.72, calcification_density: 1.2, lesion_burden: 0.11, seed: 103 } },
  { id: "lakes-31", name: "Hypoechoic lakes", ga: 31, note: "Multiple intervillous lakes", ph: { thickness_mm: 36, heterogeneity: 0.55, calcification_density: 0.6, lesion_burden: 0.17, seed: 104 } },
  { id: "calcified-33", name: "Early heavy calcification", ga: 33, note: "Premature placental ageing pattern", ph: { thickness_mm: 30, heterogeneity: 0.45, calcification_density: 1.8, lesion_burden: 0.04, seed: 105 } },
  { id: "thin-36", name: "Thin placenta", ga: 36, note: "Thickness well below GA in mm", ph: { thickness_mm: 21, heterogeneity: 0.3, calcification_density: 0.4, lesion_burden: 0.02, seed: 106 } },
];
