"use client";
import { useEffect, useRef } from "react";
import { buildAnatomy, makeSpeckleBank, renderFrame, toImageData } from "@/lib/ultrasound";

export function HeroScanner() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d"); if (!ctx) return;
    const N = 384, bank = makeSpeckleBank(N, 4, 7);
    const anat = buildAnatomy({ thickness_mm: 38, heterogeneity: 0.6, calcification_density: 0.9, lesion_burden: 0.1, seed: 9 }, { lateral: 0, depth_cm: 16 }, N);
    let f = 0, raf = 0, last = 0; const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const loop = (t: number) => { if (t - last > 70) { last = t; ctx.putImageData(toImageData(ctx, renderFrame(anat, bank, { gain: 1, tgc: [1, 1, 1.05], frame: f++ }), N), 0, 0); } if (!reduce) raf = requestAnimationFrame(loop); };
    loop(100); return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="relative rounded-[14px] bg-console p-3 shadow-lg">
      <canvas ref={ref} width={384} height={384} className="block h-auto w-full rounded-lg" aria-label="Live simulated ultrasound of an anterior placenta" />
      <div className="absolute bottom-5 left-5 font-mono text-xs text-[#cfe7e4] opacity-85">SIMULATED · convex probe · OB preset</div>
    </div>
  );
}
