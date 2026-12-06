/* ============================================================================
 * In-browser analysis engine (demo mode). Mirrors the Python reference path:
 *   standardise -> classical placenta segmentation -> biomarkers ->
 *   reference logistic model -> red flags -> recommendation.
 * Coefficients are injected from ai_models/mama_ai/reference_model.json at build.
 * ========================================================================== */
const AI = (() => {
  const REF = window.__REFERENCE_MODEL__;
  const sig = (z) => 1 / (1 + Math.exp(-z));

  function resample(img, N, M, mask) { // area-average N -> M
    const out = new Float32Array(M * M), sm = new Uint8Array(M * M), f = N / M;
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      let s = 0, c = 0, ms = 0;
      for (let yy = Math.floor(y * f); yy < Math.floor((y + 1) * f); yy++) for (let xx = Math.floor(x * f); xx < Math.floor((x + 1) * f); xx++) {
        s += img[yy * N + xx]; c++; if (mask) ms += mask[yy * N + xx];
      }
      out[y * M + x] = s / c; sm[y * M + x] = mask ? (ms / c > 0.5 ? 1 : 0) : 1;
    }
    return { img: out, sector: sm };
  }

  function median3(a, w, h) {
    const o = new Float32Array(a.length), b = new Float32Array(9);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx)); b[k++] = a[yy * w + xx];
      }
      b.sort(); o[y * w + x] = b[4];
    }
    return o;
  }

  function standardize(img, N, sector, M = 128) {
    const steps = [`decoded ${N}x${N}`, "overlay removal (none detected)"];
    const r = resample(img, N, M, sector); let a = r.img; const s = r.sector;
    steps.push(`sector crop + resample ${M}x${M}`);
    const vals = []; for (let i = 0; i < a.length; i++) if (s[i]) vals.push(a[i]);
    const lo = US.quantile(vals, 0.01), hi = US.quantile(vals, 0.99);
    const lin = a.map((v) => Math.min(1, Math.max(0, (v - lo) / Math.max(hi - lo, 1e-6))));
    const hist = new Float32Array(256); let tot = 0;
    for (let i = 0; i < lin.length; i++) if (s[i]) { hist[Math.min(255, (lin[i] * 256) | 0)]++; tot++; }
    for (let k = 1; k < 256; k++) hist[k] += hist[k - 1];
    a = lin.map((v, i) => s[i] ? 0.6 * v + 0.4 * hist[Math.min(255, (v * 256) | 0)] / tot : 0);
    steps.push("intensity normalisation (percentile + histogram)");
    a = median3(a, M, M); for (let i = 0; i < a.length; i++) if (!s[i]) a[i] = 0;
    steps.push("median despeckle 3x3");
    return { img: a, sector: s, M, steps };
  }

  function quality(st, roiArea) {
    const { img, sector, M } = st;
    const b = US.boxBlur(img, M, M, 1); let lapv = 0, n = 0, m = 0, sd = 0, cov = 0, sat = 0;
    const vals = [];
    for (let y = 1; y < M - 1; y++) for (let x = 1; x < M - 1; x++) {
      const i = y * M + x; if (!sector[i]) continue;
      const l = b[i - 1] + b[i + 1] + b[i - M] + b[i + M] - 4 * b[i]; lapv += l * l; n++; vals.push(img[i]);
    }
    for (const v of vals) m += v; m /= vals.length; for (const v of vals) { sd += (v - m) ** 2; if (v > 0.98) sat++; } sd = Math.sqrt(sd / vals.length);
    for (let i = 0; i < sector.length; i++) cov += sector[i]; cov /= sector.length;
    const sharp = Math.min(1, lapv / n / 2e-4), contrast = Math.min(1, sd / 0.22), coverage = Math.min(1, cov / 0.35);
    const sector_n = sector.reduce((s, v) => s + v, 0), roi_vis = Math.min(1, (roiArea / Math.max(1, sector_n)) / 0.2);
    const satf = sat / vals.length;
    const q = 0.2 * sharp + 0.15 * contrast + 0.1 * coverage + 0.45 * roi_vis + 0.1 * (1 - Math.min(1, 5 * satf));
    return { q: Math.max(0, Math.min(1, q)), components: { sharpness: sharp, contrast, coverage, target_visibility: roi_vis, saturation: satf } };
  }

  function segment(st, topFrac = 0.19) {
    const { img, sector, M } = st, sm = US.boxBlur(US.boxBlur(img, M, M, 1), M, M, 1);
    let y0 = M, y1 = 0;
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) if (sector[y * M + x]) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const h = y1 - y0, start = y0 + Math.floor(topFrac * h), bandEnd = y0 + Math.floor((topFrac + 0.12) * h);
    const band = []; for (let y = start; y < bandEnd; y++) for (let x = 0; x < M; x++) if (sector[y * M + x]) band.push(sm[y * M + x]);
    const mask = new Uint8Array(M * M); if (band.length < 20) return mask;
    const thr = 0.40 * Math.max(US.quantile(band, 0.8), 0.6), run = 10;  // floor stops leaks when the placenta is out of view
    for (let x = 0; x < M; x++) {
      if (!sector[start * M + x]) continue;
      let cnt = 0, bot = -1;
      for (let y = start; y < M; y++) {
        const low = sm[y * M + x] < thr || !sector[y * M + x];
        cnt = low ? cnt + 1 : 0;
        if (cnt >= run) { bot = y - run + 1; break; }
      }
      if (bot < 0) bot = start;
      if (bot - start > 3) for (let y = start; y < bot; y++) mask[y * M + x] = 1;
    }
    // keep largest connected component
    const lab = new Int32Array(M * M); let best = 0, bestN = 0, cur = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i] && !lab[i]) {
      cur++; let nn = 0; const stack = [i]; lab[i] = cur;
      while (stack.length) { const j = stack.pop(); nn++; const x = j % M, y = (j / M) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy, k = yy * M + xx;
          if (xx >= 0 && yy >= 0 && xx < M && yy < M && mask[k] && !lab[k]) { lab[k] = cur; stack.push(k); } } }
      if (nn > bestN) { bestN = nn; best = cur; }
    }
    for (let i = 0; i < mask.length; i++) mask[i] = lab[i] === best && best ? 1 : 0;
    return mask;
  }

  function biomarkers(st, mask, ga, depthCm) {
    const { img, sector, M } = st, rr = REF.image.reference_ranges;
    let area = 0; for (const v of mask) area += v;
    if (area < 80) return { roi_found: false, thickness_z: 0, heterogeneity_z: 0, calcification_z: 0, lesion_z: 0, area_fraction: 0 };
    let y0 = M, y1 = 0, secN = 0;
    for (let i = 0; i < sector.length; i++) if (sector[i]) { secN++; const y = (i / M) | 0; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const mmpp = depthCm * 10 / Math.max(1, y1 - y0);
    const ext = []; for (let x = 0; x < M; x++) { let c = 0; for (let y = 0; y < M; y++) c += mask[y * M + x]; if (c) ext.push(c); }
    ext.sort((a, b) => a - b); const thickness = ext[Math.floor(0.35 * (ext.length - 1))] * mmpp;
    const g3 = US.boxBlur(US.boxBlur(img, M, M, 2), M, M, 2);
    let m = 0, sd = 0; const roi = [];
    for (let i = 0; i < mask.length; i++) if (mask[i]) { m += g3[i]; roi.push(img[i]); } m /= area;
    for (let i = 0; i < mask.length; i++) if (mask[i]) sd += (g3[i] - m) ** 2; sd = Math.sqrt(sd / area);
    const het = sd / (m + 1e-6);
    const secVals = []; for (let i = 0; i < img.length; i++) if (sector[i]) secVals.push(img[i]);
    const bthr = Math.max(US.quantile(secVals, 0.995), 0.8); let peaks = 0;
    for (let y = 1; y < M - 1; y++) for (let x = 1; x < M - 1; x++) {
      const i = y * M + x; if (!mask[i] || img[i] <= bthr) continue; let isMax = true;
      for (let dy = -1; dy <= 1 && isMax; dy++) for (let dx = -1; dx <= 1; dx++) if (img[i + dy * M + dx] > img[i]) { isMax = false; break; }
      if (isMax) peaks++;
    }
    const calc = peaks / area, med = US.quantile(roi, 0.5), g15 = US.boxBlur(img, M, M, 1);
    let les = 0; for (let i = 0; i < mask.length; i++) if (mask[i] && g15[i] < 0.6 * med) les++;
    const lesion = les / area, gaw = ga || 28;
    const r2 = (v) => Math.round(v * 100) / 100;
    return {
      roi_found: true, thickness_mm: Math.round(thickness * 10) / 10, thickness_z: r2((thickness - gaw) / rr.thickness_mm.sd_mm),
      heterogeneity: Math.round(het * 1000) / 1000, heterogeneity_z: r2((het - rr.heterogeneity.mean) / rr.heterogeneity.sd),
      calcification_fraction: Math.round(calc * 1e4) / 1e4, calcification_z: r2((calc - rr.calcification_fraction.mean) / rr.calcification_fraction.sd),
      lesion_fraction: Math.round(lesion * 1000) / 1000, lesion_z: r2((lesion - rr.lesion_fraction.mean) / rr.lesion_fraction.sd),
      area_fraction: Math.round(area / secN * 1000) / 1000,
    };
  }

  function clinicalFeatures(c) {
    const num = (v) => (v === null || v === undefined || v === "" || isNaN(+v)) ? NaN : +v;
    const age = num(c.maternal_age), grav = num(c.gravidity), ga = num(c.gestational_age_weeks), hb = num(c.hemoglobin_g_dl), muac = num(c.muac_cm), sfh = num(c.fundal_height_cm);
    return {
      primigravida: grav === 1 ? 1 : 0, age_under_20: age < 20 ? 1 : 0, malaria_rdt_positive: c.malaria_rdt === "positive" ? 1 : 0,
      fever_last_7d: c.fever_last_7d ? 1 : 0, iptp_doses: Math.min(3, num(c.iptp_doses) || 0), itn_use: c.itn_use ? 1 : 0,
      hiv_positive: c.hiv_status === "positive" ? 1 : 0, hb_deficit: isNaN(hb) ? 0 : Math.max(0, 11 - hb),
      high_endemicity: c.endemicity === "high" ? 1 : 0, moderate_endemicity: c.endemicity === "moderate" ? 1 : 0,
      muac_low: muac < 23 ? 1 : 0, sfh_lag_cm: (isNaN(ga) || isNaN(sfh)) ? 0 : Math.max(0, ga - sfh - 2),
    };
  }

  function predict(clinical, bio, q) {
    const d = clinicalFeatures(clinical), co = REF.clinical.coefficients, contrib = {};
    let zc = REF.clinical.intercept;
    for (const k in co) { const v = co[k] * (d[k] || 0); if (Math.abs(v) > 1e-9) contrib["clinical:" + k] = v; zc += v; }
    const useImg = bio && bio.roi_found && q >= REF.fusion.quality_floor;
    let zi = 0;
    if (useImg) for (const k in REF.image.coefficients) {
      const v = REF.image.coefficients[k] * Math.max(-2, Math.min(4, bio[k] || 0)); zi += v; contrib["image:" + k] = q * v;
    }
    const z = REF.fusion.w_clinical * zc + REF.fusion.w_image * (useImg ? q : 0) * zi;
    const sorted = Object.fromEntries(Object.entries(contrib).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])));
    return { probability: sig(z), clinical_probability: sig(zc), image_probability: useImg ? sig(REF.clinical.intercept + zi) : null, image_used: !!useImg, contributions: sorted };
  }

  function category(p) { const t = REF.risk_thresholds; return p >= t.high ? "high" : p >= t.moderate ? "moderate" : "low"; }

  function redFlags(c) {
    const rf = REF.red_flags, f = [], hb = c.hemoglobin_g_dl, s = c.systolic_bp, d = c.diastolic_bp;
    if (hb != null && hb !== "" && +hb < rf.severe_anaemia_hb) f.push({ code: "SEVERE_ANAEMIA", severity: "urgent", text: `Hb ${hb} g/dL is below ${rf.severe_anaemia_hb}` });
    else if (hb != null && hb !== "" && +hb < 11) f.push({ code: "ANAEMIA", severity: "warning", text: `Hb ${hb} g/dL (below 11)` });
    if (s && d && (+s >= rf.severe_hypertension_sbp || +d >= rf.severe_hypertension_dbp)) f.push({ code: "SEVERE_HYPERTENSION", severity: "urgent", text: `BP ${s}/${d}` });
    else if (s && d && (+s >= rf.hypertension_sbp || +d >= rf.hypertension_dbp)) f.push({ code: "HYPERTENSION", severity: "warning", text: `BP ${s}/${d}` });
    if (c.malaria_rdt === "positive") f.push({ code: "MALARIA_RDT_POSITIVE", severity: c.fever_last_7d ? "urgent" : "warning", text: "Positive malaria RDT: treat per national guideline" });
    if (clinicalFeatures(c).sfh_lag_cm >= 2) f.push({ code: "SFH_LAG", severity: "warning", text: "Fundal height lags gestational age by more than 4 cm: possible growth restriction" });
    return f;
  }

  function recommendation(cat, flags, imageUsed, q) {
    const urgent = flags.some((f) => f.severity === "urgent");
    let level, action;
    if (urgent) { level = "urgent_referral"; action = "Refer the same day to the nearest facility with a clinician."; }
    else if (cat === "high") { level = "referral"; action = "Refer within 72 hours for clinician review, malaria testing (RDT/microscopy) and obstetric ultrasound."; }
    else if (cat === "moderate") { level = "enhanced_follow_up"; action = "Confirm IPTp-SP schedule and ITN use; repeat assessment at next ANC contact (within 4 weeks)."; }
    else { level = "routine"; action = "Continue routine ANC schedule, IPTp-SP per guideline and nightly ITN use."; }
    const notes = [];
    if (!imageUsed) notes.push("Image not used (missing or quality below threshold). The estimate uses clinical data only; rescan if possible.");
    else if (q < 0.6) notes.push("Image quality is marginal. Consider rescanning with the placenta centred.");
    return { level, action, notes };
  }

  const DISCLAIMER = "Research prototype: decision support only. Not a diagnostic device. Risk estimates have not been clinically validated. Always follow national ANC and malaria-in-pregnancy guidelines and clinical judgement.";

  /** Full analysis. capture: {img Float32, N, sector Uint8, depth_cm} or null */
  function analyse(capture, clinical) {
    const t0 = performance.now(); let st = null, mask = null, bio = null, q = 0, qc = {};
    if (capture) {
      st = standardize(capture.img, capture.N, capture.sector);
      mask = segment(st);
      const area = mask.reduce((s, v) => s + v, 0);
      const qq = quality(st, area); q = qq.q; qc = qq.components;
      st.steps.push(`quality ${q.toFixed(2)}`);
      bio = biomarkers(st, mask, +clinical.gestational_age_weeks, capture.depth_cm || 16);
    }
    const ref = predict(clinical, bio, q), cat = category(ref.probability), flags = redFlags(clinical);
    return {
      model: { mode: "reference", version: REF.version, name: REF.name },
      risk: { placental_malaria_probability: ref.probability, category: cat,
        scores: { fusion: ref.probability, clinical_only: ref.clinical_probability, image_only: ref.image_probability } },
      biomarkers: bio, image_used: ref.image_used, image_quality: q, quality_components: qc,
      standardization: st ? { steps: st.steps } : null,
      contributions: Object.fromEntries(Object.entries(ref.contributions).slice(0, 10)),
      red_flags: flags, recommendation: recommendation(cat, flags, ref.image_used, q), disclaimer: DISCLAIMER,
      latency_ms: Math.round(performance.now() - t0), _st: st, _mask: mask,
    };
  }

  /** Render standardized image + mask outline + attention heat to a canvas. */
  function drawOverlay(canvas, st, mask, withHeat = true) {
    const M = st.M, ctx = canvas.getContext("2d"); canvas.width = M; canvas.height = M;
    const id = ctx.createImageData(M, M), p = id.data;
    let med = 0; if (mask) { const r = []; for (let i = 0; i < mask.length; i++) if (mask[i]) r.push(st.img[i]); med = r.length ? US.quantile(r, 0.5) : 0; }
    let heat = new Float32Array(M * M);
    if (mask && withHeat) {
      for (let i = 0; i < heat.length; i++) if (mask[i]) heat[i] = (st.img[i] < 0.6 * med ? 2.5 : 0) + (st.img[i] > 0.9 ? 4 : 0);
      heat = US.boxBlur(US.boxBlur(heat, M, M, 2), M, M, 2);
    }
    for (let i = 0; i < M * M; i++) {
      let v = st.img[i] * 255, r = v, g = v, b = v; const h = Math.min(1, heat[i]);
      if (h > 0.02) { r = r * (1 - 0.5 * h) + 255 * 0.5 * h; g = g * (1 - 0.3 * h); b = b * (1 - 0.4 * h); }
      if (mask && mask[i]) { const x = i % M, y = (i / M) | 0;
        const edge = x === 0 || y === 0 || x === M - 1 || y === M - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - M] || !mask[i + M];
        if (edge) { r = 40; g = 220; b = 160; } }
      p[4 * i] = r; p[4 * i + 1] = g; p[4 * i + 2] = b; p[4 * i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  }

  return { analyse, drawOverlay, category, redFlags, predict, DISCLAIMER, REF };
})();
