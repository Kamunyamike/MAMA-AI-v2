"use client";
/* Dependency-free SVG charts, coloured from theme tokens. */
import { REF } from "@/lib/analysis";
import { catColor } from "./ui";

export function Gauge({ p, cat }: { p: number; cat: string }) {
  const t = REF.risk_thresholds, cx = 120, cy = 124, R = 96;
  const xy = (f: number, r = R) => [cx + r * Math.cos(Math.PI + f * Math.PI), cy + r * Math.sin(Math.PI + f * Math.PI)];
  const arc = (f0: number, f1: number, col: string, key: string) => { const [x0, y0] = xy(f0), [x1, y1] = xy(f1); return <path key={key} d={`M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1}`} stroke={col} strokeWidth={16} fill="none" />; };
  const pc = Math.max(0.005, Math.min(0.999, p)), [nx, ny] = xy(pc, R - 24);
  return (
    <svg viewBox="0 0 240 140" role="img" aria-label={`Risk ${Math.round(p * 100)} percent, ${cat}`} className="mx-auto w-full max-w-[240px]">
      {arc(0, t.moderate, "rgb(var(--ok-soft))", "a")}{arc(t.moderate, t.high, "rgb(var(--warn-soft))", "b")}{arc(t.high, 1, "rgb(var(--crit-soft))", "c")}
      {arc(0, pc, catColor(cat), "d")}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="rgb(var(--ink))" strokeWidth={3} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={6} fill="rgb(var(--ink))" />
      <text x={cx - R} y={cy + 14} textAnchor="middle" fill="rgb(var(--ink-3))" fontSize={11} fontFamily="var(--font-mono)">0</text>
      <text x={cx + R} y={cy + 14} textAnchor="middle" fill="rgb(var(--ink-3))" fontSize={11} fontFamily="var(--font-mono)">100</text>
    </svg>
  );
}

export interface Pt { x: number; y: number; label?: string; color?: string }
export function LineChart({ series, yMin, yMax, xMin, xMax, xLabel, yFmt, band, hlines, aria, xFmt }: {
  series: { color: string; pts: Pt[]; name?: string }[]; yMin?: number; yMax?: number; xMin?: number; xMax?: number; xLabel?: string;
  yFmt?: (v: number) => string; xFmt?: (v: number) => string; band?: { x: number; lo: number; hi: number }[]; hlines?: { y: number; label: string; color: string }[]; aria: string;
}) {
  const W = 360, H = 210, L = 40, R = 10, T = 12, B = 34;
  const xs = series.flatMap((s) => s.pts.map((p) => p.x)).concat((band ?? []).map((b) => b.x));
  const ys = series.flatMap((s) => s.pts.map((p) => p.y)).concat((band ?? []).flatMap((b) => [b.lo, b.hi]));
  if (!xs.length) return <div className="rounded-card border border-dashed border-line p-6 text-center text-ink-3">No data yet</div>;
  const x0 = xMin ?? Math.min(...xs), x1 = xMax ?? Math.max(...xs, x0 + 1), y0 = yMin ?? Math.min(...ys), y1 = yMax ?? Math.max(...ys, y0 + 1);
  const X = (x: number) => L + ((W - L - R) * (x - x0)) / (x1 - x0 || 1), Y = (y: number) => H - B - ((H - T - B) * (y - y0)) / (y1 - y0 || 1);
  const ticks = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) / n) * i);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria} className="chart w-full">
      <g className="grid">{ticks(y0, y1, 4).map((t) => <g key={t}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} /><text x={L - 6} y={Y(t) + 4} textAnchor="end">{yFmt ? yFmt(t) : Math.round(t * 10) / 10}</text></g>)}</g>
      {ticks(x0, x1, Math.min(6, Math.max(1, Math.round(x1 - x0)))).map((t) => <text key={t} x={X(t)} y={H - B + 16} textAnchor="middle">{xFmt ? xFmt(t) : Math.round(t)}</text>)}
      {xLabel && <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle">{xLabel}</text>}
      {band && band.length > 1 && <polygon fill="rgb(var(--ok-soft))" opacity={0.8} points={band.map((b) => `${X(b.x)},${Y(b.hi)}`).join(" ") + " " + band.slice().reverse().map((b) => `${X(b.x)},${Y(b.lo)}`).join(" ")} />}
      {(hlines ?? []).map((h) => <g key={h.label}><line x1={L} x2={W - R} y1={Y(h.y)} y2={Y(h.y)} stroke={h.color} strokeDasharray="4 4" /><text x={W - R} y={Y(h.y) - 4} textAnchor="end" style={{ fill: h.color }}>{h.label}</text></g>)}
      {series.map((s, si) => {
        const pts = s.pts.slice().sort((a, b) => a.x - b.x);
        return <g key={si}>
          {pts.length > 1 && <polyline fill="none" stroke={s.color} strokeWidth={2.2} points={pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")} />}
          {pts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={i === pts.length - 1 ? 5 : 3.5} fill={p.color ?? s.color} stroke="rgb(var(--surface))" strokeWidth={1.5}><title>{p.label ?? `${p.x}: ${p.y}`}</title></circle>)}
        </g>;
      })}
    </svg>
  );
}

export function Histogram({ values, bins = 10, lo = 0, hi = 1, aria }: { values: number[]; bins?: number; lo?: number; hi?: number; aria: string }) {
  const W = 420, H = 150, L = 30, B = 26, T = 8, c = new Array(bins).fill(0);
  values.forEach((v) => c[Math.min(bins - 1, Math.max(0, Math.floor(((v - lo) / (hi - lo)) * bins)))]++);
  const m = Math.max(1, ...c), bw = (W - L - 6) / bins;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria} className="chart w-full">
      <g className="grid"><line x1={L} x2={W} y1={H - B} y2={H - B} /></g>
      {c.map((n, i) => { const h = ((H - B - T) * n) / m; return <rect key={i} x={L + i * bw + 1} y={H - B - h} width={bw - 2} height={h} rx={2} fill="rgb(var(--accent))" opacity={0.45 + 0.55 * (i / bins)}><title>{n}</title></rect>; })}
      {Array.from({ length: Math.floor(bins / 2) + 1 }, (_, k) => k * 2).map((i) => <text key={i} x={L + i * bw} y={H - 8} textAnchor="middle">{(lo + ((hi - lo) * i) / bins).toFixed(1)}</text>)}
      <text x={L - 6} y={T + 8} textAnchor="end">{m}</text>
    </svg>
  );
}

/** Vertical bars over categories (e.g. weekly counts). */
export function Bars({ data, aria, color = "rgb(var(--accent))", fmt }: { data: { label: string; value: number }[]; aria: string; color?: string; fmt?: (l: string) => string }) {
  const W = 560, H = 180, L = 30, B = 30, T = 10, m = Math.max(1, ...data.map((d) => d.value)), bw = (W - L - 8) / Math.max(1, data.length);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria} className="chart w-full">
      <g className="grid">{[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={H - B - (H - B - T) * f} y2={H - B - (H - B - T) * f} /><text x={L - 6} y={H - B - (H - B - T) * f + 4} textAnchor="end">{Math.round(m * f)}</text></g>)}</g>
      {data.map((d, i) => { const h = ((H - B - T) * d.value) / m; return <g key={d.label}><rect x={L + i * bw + 2} y={H - B - h} width={Math.max(2, bw - 4)} height={h} rx={2} fill={color}><title>{`${d.label}: ${d.value}`}</title></rect>
        {(data.length <= 10 || i % Math.ceil(data.length / 8) === 0) && <text x={L + i * bw + bw / 2} y={H - 12} textAnchor="middle">{fmt ? fmt(d.label) : d.label}</text>}</g>; })}
    </svg>
  );
}

/** Funnel: stage widths proportional to the first stage's count, drop-off share between stages. */
export function Funnel({ stages, aria }: { stages: { stage: string; count: number }[]; aria: string }) {
  const W = 900, rowH = 30, gap = 8, top = Math.max(1, stages[0]?.count ?? 1), L = 170, maxW = W - L - 110;
  return (
    <svg viewBox={`0 0 ${W} ${stages.length * (rowH + gap)}`} role="img" aria-label={aria} className="chart w-full">
      {stages.map((s, i) => { const w = Math.max(4, (maxW * s.count) / top), y = i * (rowH + gap); const prev = i ? stages[i - 1].count : null;
        return <g key={s.stage}>
          <text x={L - 10} y={y + rowH / 2 + 4} textAnchor="end" style={{ fill: "rgb(var(--ink-2))", font: "12.5px var(--font-body)" }}>{s.stage}</text>
          <rect x={L} y={y} width={w} height={rowH} rx={6} fill="rgb(var(--accent))" opacity={1 - i * 0.11} />
          <text x={L + w + 8} y={y + rowH / 2 + 4} style={{ fill: "rgb(var(--ink))", font: "600 12.5px var(--font-mono)" }}>{s.count}{prev ? ` · ${Math.round((100 * s.count) / Math.max(1, prev))}%` : ""}</text>
        </g>; })}
    </svg>
  );
}
