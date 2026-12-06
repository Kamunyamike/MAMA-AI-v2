"use client";
import { useEffect, useRef } from "react";
import { featureLabel, paintGray, paintOverlay, REF, category as cat } from "@/lib/analysis";
import type { Analysis } from "@/lib/types";
import { Gauge } from "./charts";
import { Card, catColor, cx, fmtP, Pill } from "./ui";

const levelTone: Record<string, string> = { urgent_referral: "border-crit bg-crit-soft", referral: "border-crit bg-crit-soft", enhanced_follow_up: "border-warn bg-warn-soft", routine: "border-accent bg-accent-soft" };

export function RiskSummary({ a }: { a: Analysis }) {
  const r = a.result;
  return (
    <Card>
      <div className="grid items-center gap-5 md:grid-cols-[260px_minmax(0,1fr)]">
        <div className="text-center">
          <Gauge p={a.probability} cat={a.category} />
          <div className="num text-4xl font-semibold" data-testid="risk-prob">{fmtP(a.probability)}</div>
          <Pill tone={a.category}>{a.category} risk</Pill>
        </div>
        <div className="flex flex-col gap-2.5">
          <div className="text-sm text-ink-3">Estimated probability of placental abnormality consistent with placental malaria</div>
          <div className={cx("rounded-r-lg border-l-4 px-3.5 py-3", levelTone[r.recommendation.level])} data-testid="recommendation">
            <h3 className="font-semibold capitalize">{r.recommendation.level.replace(/_/g, " ")}</h3>
            <p>{r.recommendation.action}</p>
            {r.recommendation.notes.map((n) => <p key={n} className="mt-1.5 text-sm">{n}</p>)}
          </div>
          {r.red_flags.map((f) => (
            <div key={f.code} className={cx("flex gap-2.5 rounded-lg px-3 py-2 text-sm", f.severity === "urgent" ? "bg-crit-soft text-crit" : "bg-warn-soft text-warn")}>
              <b className="capitalize">{f.code.replace(/_/g, " ").toLowerCase()}</b><span>{f.text}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function ZRow({ label, z, raw, unit }: { label: string; z?: number; raw?: number; unit?: string }) {
  const pos = Math.max(0, Math.min(100, 50 + (z ?? 0) * 12.5));
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)_64px] items-center gap-2.5 text-[13px]">
      <span>{label}<span className="num block text-[11.5px] text-ink-3">{raw ?? "-"}{unit ?? ""}</span></span>
      <div className="relative h-3.5 rounded bg-[linear-gradient(90deg,rgb(var(--surface-2))_0_25%,rgb(var(--ok-soft))_25%_75%,rgb(var(--surface-2))_75%)]" title={`z = ${z}`}>
        <b className="absolute -top-[3px] h-5 w-1 -translate-x-0.5 rounded bg-ink" style={{ left: `${pos}%` }} />
      </div>
      <span className="num">z {z == null ? "-" : (z > 0 ? "+" : "") + z.toFixed(1)}</span>
    </div>
  );
}

function ScoreRow({ label, v }: { label: string; v: number | null | undefined }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)_52px] items-center gap-2.5 text-[13px]">
      <span>{label}</span>
      <div className="relative h-2.5 rounded bg-surface-2"><i className="absolute inset-y-0 left-0 rounded" style={{ width: `${v == null ? 0 : v * 100}%`, background: catColor(cat(v ?? 0)) }} /></div>
      <span className="num">{fmtP(v ?? null)}</span>
    </div>
  );
}

export function RiskDetail({ a }: { a: Analysis }) {
  const r = a.result, b = r.biomarkers, raw = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (a._st && raw.current && ov.current) { paintGray(raw.current, a._st); paintOverlay(ov.current, a._st, a._mask); } }, [a]);
  const contrib = Object.entries(r.contributions ?? {}), maxC = Math.max(0.3, ...contrib.map(([, v]) => Math.abs(v)));
  const hasImg = !!a._st || !!r.images?.overlay_png;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Image findings" aside={`quality ${(r.image_quality ?? 0).toFixed(2)} · ${r.image_used ? "used in estimate" : "not used"}`}>
        {hasImg ? (
          <div className="grid grid-cols-2 gap-2.5">
            <figure className="flex flex-col gap-1">{a._st ? <canvas ref={raw} className="w-full rounded-lg bg-black" aria-label="Standardised frame" /> :
              /* eslint-disable-next-line @next/next/no-img-element */ <img alt="Standardised frame" className="w-full rounded-lg bg-black" src={`data:image/png;base64,${r.images?.standardized_png}`} />}
              <figcaption className="text-xs text-ink-3">Standardised frame</figcaption></figure>
            <figure className="flex flex-col gap-1">{a._st ? <canvas ref={ov} className="w-full rounded-lg bg-black" aria-label="Placenta ROI overlay" /> :
              /* eslint-disable-next-line @next/next/no-img-element */ <img alt="Placenta ROI overlay" className="w-full rounded-lg bg-black" src={`data:image/png;base64,${r.images?.overlay_png}`} />}
              <figcaption className="text-xs text-ink-3">Placenta ROI (green) · attention (red)</figcaption></figure>
          </div>
        ) : <div className="rounded-card border border-dashed border-line p-6 text-center text-ink-3">No image for this assessment (clinical data only).</div>}
        {b?.roi_found ? (
          <div className="flex flex-col gap-2.5">
            <ZRow label="Placental thickness" z={b.thickness_z} raw={b.thickness_mm} unit=" mm" />
            <ZRow label="Echotexture heterogeneity" z={b.heterogeneity_z} raw={b.heterogeneity} />
            <ZRow label="Calcification foci" z={b.calcification_z} raw={b.calcification_fraction} />
            <ZRow label="Hypoechoic lesions" z={b.lesion_z} raw={b.lesion_fraction} />
            <p className="text-xs text-ink-3">Green band = within ±2 SD of reference. Reference ranges come from simulated normal placentas and must be replaced with population norms.</p>
          </div>
        ) : hasImg ? <p className="text-sm text-ink-3">No placental region found; the estimate uses clinical data only.</p> : null}
      </Card>
      <Card title="How the estimate was built">
        <div className="flex flex-col gap-2">
          <ScoreRow label="Clinical data only" v={r.risk.scores.clinical_only} />
          <ScoreRow label="Image biomarkers only" v={r.risk.scores.image_only} />
          <ScoreRow label="Fused estimate" v={r.risk.scores.fusion} />
        </div>
        <h3 className="mt-1 font-semibold">Main contributors <span className="text-sm font-normal text-ink-3">(log-odds; right raises risk)</span></h3>
        <div className="flex flex-col gap-2">
          {contrib.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[150px_minmax(0,1fr)_52px] items-center gap-2.5 text-[13px]">
              <span>{featureLabel(k)}</span>
              <div className="relative h-2.5 rounded bg-surface-2">
                <span className="absolute -inset-y-1 left-1/2 w-px bg-ink-3" />
                <i className="absolute inset-y-0 rounded" style={v >= 0 ? { left: "50%", width: `${(v / maxC) * 50}%`, background: "rgb(var(--crit))" } : { left: `${50 + (v / maxC) * 50}%`, width: `${(-v / maxC) * 50}%`, background: "rgb(var(--ok))" }} />
              </div>
              <span className="num">{v > 0 ? "+" : ""}{v.toFixed(2)}</span>
            </div>
          ))}
        </div>
        <details className="text-sm"><summary className="cursor-pointer">Standardisation and provenance</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs">{[...(r.standardization?.steps ?? []), `model: ${a.model_name} ${a.model_version} (${a.model_mode})`, `thresholds: moderate ≥ ${REF.risk_thresholds.moderate}, high ≥ ${REF.risk_thresholds.high}`, `latency: ${r.latency_ms} ms`].join("\n")}</pre>
        </details>
      </Card>
    </div>
  );
}
