/* Scan-to-Insight pipeline as an SVG strip; the clinical record joins at AI inference. */
export function PipelineDiagram() {
  const steps: [string, string][] = [["Portable ultrasound", "handheld probe"], ["Image capture", "guided sweep, QC"], ["Mobile app", "consent, ANC, offline"], ["Cloud upload", "TLS, checksum"],
    ["Storage", "object store, DB"], ["AI inference", "U-Net, fusion"], ["Risk engine", "calibration, red flags"], ["Dashboard", "CHW, clinician"], ["Referral", "tracked to outcome"]];
  const w = 104, gap = 14, y = 34, h = 62;
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${steps.length * (w + gap) + 8} 170`} className="w-full min-w-[820px]" role="img" aria-label="Scan-to-Insight pipeline from portable ultrasound to referral">
        <defs><marker id="pa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="rgb(var(--ink-3))" /></marker></defs>
        {steps.map(([t, d], i) => { const x = 4 + i * (w + gap), hot = i === 5 || i === 6; return <g key={t}>
          <rect x={x} y={y} width={w} height={h} rx={9} fill={hot ? "rgb(var(--accent-soft))" : "rgb(var(--surface-2))"} stroke={hot ? "rgb(var(--accent))" : "rgb(var(--line))"} />
          <text x={x + w / 2} y={y + 26} textAnchor="middle" style={{ fill: "rgb(var(--ink))", font: "600 11.5px var(--font-body)" }}>{t}</text>
          <text x={x + w / 2} y={y + 44} textAnchor="middle" style={{ fill: "rgb(var(--ink-3))", font: "10px var(--font-body)" }}>{d}</text>
          {i < steps.length - 1 && <line x1={x + w} y1={y + h / 2} x2={x + w + gap - 2} y2={y + h / 2} stroke="rgb(var(--ink-3))" markerEnd="url(#pa)" />}
        </g>; })}
        {(() => { const cx = 4 + 5 * (w + gap) + w / 2; return <g>
          <rect x={cx - 75} y={128} width={150} height={32} rx={8} fill="rgb(var(--surface))" stroke="rgb(var(--ochre))" strokeDasharray="4 3" />
          <text x={cx} y={148} textAnchor="middle" style={{ fill: "rgb(var(--ink-2))", font: "11px var(--font-body)" }}>Maternal clinical record</text>
          <line x1={cx} y1={128} x2={cx} y2={y + h + 2} stroke="rgb(var(--ochre))" markerEnd="url(#pa)" />
        </g>; })()}
        <text x={4} y={20} style={{ fill: "rgb(var(--ink-3))", font: "11px var(--font-mono)" }}>FIELD</text>
        <text x={4 + 3 * (w + gap)} y={20} style={{ fill: "rgb(var(--ink-3))", font: "11px var(--font-mono)" }}>CLOUD / COUNTY SERVER</text>
        <text x={4 + 7 * (w + gap)} y={20} style={{ fill: "rgb(var(--ink-3))", font: "11px var(--font-mono)" }}>CARE</text>
      </svg>
    </div>
  );
}
