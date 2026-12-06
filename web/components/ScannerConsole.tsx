"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { analyse } from "@/lib/analysis";
import { uid } from "@/lib/store";
import type { CaptureRecord } from "@/lib/types";
import { buildAnatomy, drawOverlay, makeSpeckleBank, renderFrame, toImageData, type Anatomy, type Phenotype } from "@/lib/ultrasound";
import { cx } from "./ui";

const N = 384;

export function ScannerConsole({ phenotype, ga, patientLabel, patientId, onCapture, captures, selected, onSelect }: {
  phenotype: Phenotype; ga: number; patientLabel: string; patientId: string;
  onCapture: (c: CaptureRecord) => void; captures: CaptureRecord[]; selected: string | null; onSelect: (id: string) => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [lat, setLat] = useState(0.6), [depth, setDepth] = useState(16), [gain, setGain] = useState(1), [tgc, setTgc] = useState(1);
  const [frozen, setFrozen] = useState(false), [sweeping, setSweeping] = useState(false);
  const [q, setQ] = useState<{ q: number; hint: string } | null>(null);
  const anat = useRef<Anatomy | null>(null), bank = useRef<Float32Array[] | null>(null), img = useRef(new Float32Array(N * N));
  const frame = useRef(0), live = useRef({ gain, tgc, depth, frozen, patientLabel });
  live.current = { gain, tgc, depth, frozen, patientLabel };

  useEffect(() => { bank.current = makeSpeckleBank(N, 5, 11); }, []);
  useEffect(() => { anat.current = buildAnatomy(phenotype, { lateral: lat, depth_cm: depth }, N); }, [phenotype, lat, depth]);

  const measure = useCallback(() => {
    if (!anat.current) return null;
    const r = analyse({ img: img.current, N, sector: anat.current.sector, depth_cm: live.current.depth }, { gestational_age_weeks: ga });
    const c = r.quality_components;
    const hint = (c.target_visibility ?? 0) < 0.6 ? "Placenta partly out of view: slide the probe." : (c.saturation ?? 0) > 0.04 ? "Image too bright: lower the gain."
      : (c.contrast ?? 0) < 0.5 ? "Low contrast: raise gain or far-field TGC." : r.image_quality >= 0.75 ? "Good frame: capture now." : "Adjust slightly for a clearer view.";
    setQ({ q: r.image_quality, hint });
    return r.image_quality;
  }, [ga]);

  useEffect(() => {
    let raf = 0, last = 0, fpsT = performance.now(), fpsN = 0, fps = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ctx = cv.current?.getContext("2d");
    const loop = (t: number) => {
      const L = live.current;
      if (ctx && anat.current && bank.current && !L.frozen && t - last > (reduce ? 400 : 55)) {
        last = t;
        renderFrame(anat.current, bank.current, { gain: L.gain, tgc: [1, 1, L.tgc], frame: frame.current++ }, img.current);
        ctx.putImageData(toImageData(ctx, img.current, N), 0, 0);
        fpsN++; if (t - fpsT > 1000) { fps = (fpsN * 1000) / (t - fpsT); fpsN = 0; fpsT = t; }
        drawOverlay(ctx, anat.current, { depth_cm: L.depth, gain: L.gain, fps, stamp: new Date().toLocaleString(), patient: L.patientLabel, frozen: L.frozen });
        if (frame.current % 12 === 0) measure();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [measure]);

  const capture = useCallback((label: string) => {
    if (!anat.current) return;
    const off = document.createElement("canvas"); off.width = off.height = N;
    const oc = off.getContext("2d")!; oc.putImageData(toImageData(oc, img.current, N), 0, 0);
    const qq = measure() ?? 0;
    onCapture({ id: uid(), img: Float32Array.from(img.current), N, sector: anat.current.sector, depth_cm: live.current.depth, png: off.toDataURL("image/png"),
      quality: qq, patientId, label, at: new Date().toISOString(), device_model: "Virtual C5-2 convex (simulator)" });
  }, [measure, onCapture, patientId]);

  const sweep = async () => {
    setSweeping(true); setFrozen(false);
    let best = { q: -1, l: 0 };
    for (let l = -0.9; l <= 0.91; l += 0.15) {
      setLat(+l.toFixed(2)); await new Promise((r) => setTimeout(r, 170));
      anat.current = buildAnatomy(phenotype, { lateral: l, depth_cm: live.current.depth }, N);
      renderFrame(anat.current, bank.current!, { gain: live.current.gain, tgc: [1, 1, live.current.tgc], frame: frame.current++ }, img.current);
      const qq = measure() ?? 0; if (qq > best.q) best = { q: qq, l };
    }
    setLat(+best.l.toFixed(2));
    anat.current = buildAnatomy(phenotype, { lateral: best.l, depth_cm: live.current.depth }, N);
    renderFrame(anat.current, bank.current!, { gain: live.current.gain, tgc: [1, 1, live.current.tgc], frame: frame.current++ }, img.current);
    await new Promise((r) => setTimeout(r, 200));
    capture("guided sweep (best of 13)"); setSweeping(false);
  };

  const mine = captures.filter((c) => c.patientId === patientId);
  const lbl = "flex flex-col gap-1 text-[12.5px] text-[#cfe7e4]";
  return (
    <section aria-label="Scanner console" className="grid gap-3.5 rounded-[14px] bg-console p-3.5 text-[#cfe7e4] lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="mx-auto aspect-square w-full max-w-[min(70vh,640px)] overflow-hidden rounded-lg bg-black">
        <canvas ref={cv} width={N} height={N} className="h-full w-full" aria-label="Live simulated B-mode ultrasound image" data-testid="us-canvas" />
      </div>
      <div className="flex flex-col gap-3 text-[13px]">
        <h3 className="text-[13px] font-semibold uppercase tracking-wider text-white">Probe controls</h3>
        <label className={lbl} htmlFor="lat">Probe position (slide left / right)<input id="lat" type="range" min={-1} max={1} step={0.05} value={lat} onChange={(e) => setLat(+e.target.value)} /></label>
        <label className={lbl} htmlFor="depth">Depth <span className="num">{depth} cm</span><input id="depth" type="range" min={10} max={20} step={1} value={depth} onChange={(e) => setDepth(+e.target.value)} /></label>
        <label className={lbl} htmlFor="gain">Gain <span className="num">{Math.round(gain * 50)}%</span><input id="gain" type="range" min={0.4} max={1.8} step={0.05} value={gain} onChange={(e) => setGain(+e.target.value)} /></label>
        <label className={lbl} htmlFor="tgc">Far-field TGC<input id="tgc" type="range" min={0.6} max={1.6} step={0.05} value={tgc} onChange={(e) => setTgc(+e.target.value)} /></label>
        <div>
          <div className="flex justify-between text-sm"><span>Frame quality</span><span className="num" data-testid="quality">{q ? q.q.toFixed(2) : "-"}</span></div>
          <div className="h-2 overflow-hidden rounded bg-[#1d2b30]"><i className="block h-full bg-[linear-gradient(90deg,#b3261e,#e6a94c_45%,#6cc58f_75%)]" style={{ width: `${(q?.q ?? 0) * 100}%` }} /></div>
          <div className="mt-1 text-xs text-[#8fb5b2]">{q?.hint}</div>
        </div>
        <div className="flex gap-2">
          <button type="button" className="rounded-lg border border-[#2a3b40] bg-[#18252a] px-3 py-1.5 font-semibold" onClick={() => setFrozen((f) => !f)}>{frozen ? "Unfreeze" : "Freeze"}</button>
          <button type="button" className="rounded-lg border border-[#2a3b40] bg-[#18252a] px-3 py-1.5 font-semibold" onClick={() => capture("manual")} data-testid="capture">Capture frame</button>
        </div>
        <button type="button" disabled={sweeping} onClick={sweep} data-testid="sweep" className="rounded-lg bg-[#4fb3b0] px-3 py-2 font-semibold text-[#062022] disabled:opacity-50">{sweeping ? "Sweeping…" : "Guided sweep + auto-capture"}</button>
        <h3 className="text-[13px] font-semibold uppercase tracking-wider text-white">Captured frames</h3>
        <div className="flex gap-2 overflow-x-auto">
          {mine.length ? mine.map((c) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={c.id} src={c.png} alt={`Captured frame, quality ${c.quality.toFixed(2)}`} title={`${c.label} · q ${c.quality.toFixed(2)}`} onClick={() => onSelect(c.id)}
              className={cx("h-[78px] w-[78px] cursor-pointer rounded-md border-2 bg-black", c.id === selected ? "border-[#4fb3b0]" : "border-transparent")} />
          )) : <span className="text-xs text-[#8fb5b2]">None yet</span>}
        </div>
      </div>
    </section>
  );
}

/** Small static thumbnail of a phenotype, for the image library. */
export function PhenotypeThumb({ ph }: { ph: Phenotype }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext("2d"); if (!c) return;
    const a = buildAnatomy(ph, { lateral: 0, depth_cm: 16 }, 96), im = renderFrame(a, makeSpeckleBank(96, 1, 3), { gain: 1.05, frame: 1 });
    c.putImageData(toImageData(c, im, 96), 0, 0);
  }, [ph]);
  return <canvas ref={ref} width={96} height={96} className="aspect-square w-full rounded-md bg-black" aria-hidden />;
}
