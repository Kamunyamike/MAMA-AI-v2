/* Small dependency-free SVG chart helpers, styled from theme tokens. */
const Charts = (() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const catColor = (c) => (c === "high" ? "var(--crit)" : c === "moderate" ? "var(--warn)" : "var(--ok)");

  function gauge(p, cat, t) {
    const W = 240, H = 140, cx = 120, cy = 124, R = 96, a0 = Math.PI, toXY = (f, r = R) => [cx + r * Math.cos(a0 + f * Math.PI), cy + r * Math.sin(a0 + f * Math.PI)];
    const arc = (f0, f1, col) => { const [x0, y0] = toXY(f0), [x1, y1] = toXY(f1); return `<path d="M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1}" stroke="${col}" stroke-width="16" fill="none"/>`; };
    const [nx, ny] = toXY(Math.min(0.999, p), R - 24);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Risk ${Math.round(p * 100)} percent, ${cat}">
      ${arc(0, t.moderate, "var(--ok-soft)")}${arc(t.moderate, t.high, "var(--warn-soft)")}${arc(t.high, 1, "var(--crit-soft)")}
      ${arc(0, Math.max(0.005, Math.min(0.999, p)), catColor(cat))}
      <line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="6" fill="var(--ink)"/>
      <text x="${cx - R}" y="${cy + 14}" text-anchor="middle" style="fill:var(--ink-3);font:11px var(--font-mono)">0</text>
      <text x="${cx + R}" y="${cy + 14}" text-anchor="middle" style="fill:var(--ink-3);font:11px var(--font-mono)">100</text></svg>`;
  }

  /** Line chart. series: [{label, color, pts:[{x,y,label?}]}], opts: {yMin,yMax,xLabel,yLabel,band:[{x,lo,hi}], hlines:[{y,label,color}]} */
  function line(series, o = {}) {
    const W = 360, H = 210, L = 40, R = 10, T = 12, B = 34;
    const xs = series.flatMap((s) => s.pts.map((p) => p.x)).concat((o.band || []).map((b) => b.x));
    const ys = series.flatMap((s) => s.pts.map((p) => p.y)).concat((o.band || []).flatMap((b) => [b.lo, b.hi]));
    if (!xs.length) return `<div class="empty">No data yet</div>`;
    const x0 = o.xMin ?? Math.min(...xs), x1 = o.xMax ?? Math.max(...xs, x0 + 1), y0 = o.yMin ?? Math.min(...ys), y1 = o.yMax ?? Math.max(...ys, y0 + 1);
    const X = (x) => L + (W - L - R) * (x - x0) / (x1 - x0 || 1), Y = (y) => H - B - (H - T - B) * (y - y0) / (y1 - y0 || 1);
    const ticks = (a, b, n) => { const st = (b - a) / n; return Array.from({ length: n + 1 }, (_, i) => a + i * st); };
    let g = `<g class="grid">${ticks(y0, y1, 4).map((t) => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${o.yFmt ? o.yFmt(t) : Math.round(t * 10) / 10}</text>`).join("")}</g>`;
    g += ticks(x0, x1, Math.min(6, Math.max(1, Math.round(x1 - x0)))).map((t) => `<text x="${X(t)}" y="${H - B + 16}" text-anchor="middle">${Math.round(t)}</text>`).join("");
    if (o.xLabel) g += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">${esc(o.xLabel)}</text>`;
    if (o.band && o.band.length > 1) {
      const up = o.band.map((b) => `${X(b.x)},${Y(b.hi)}`).join(" "), dn = o.band.slice().reverse().map((b) => `${X(b.x)},${Y(b.lo)}`).join(" ");
      g += `<polygon points="${up} ${dn}" fill="var(--ok-soft)" opacity=".8"/>`;
    }
    (o.hlines || []).forEach((h) => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(h.y)}" y2="${Y(h.y)}" stroke="${h.color}" stroke-dasharray="4 4"/><text x="${W - R}" y="${Y(h.y) - 4}" text-anchor="end" style="fill:${h.color}">${esc(h.label)}</text>`; });
    series.forEach((s) => {
      const pts = s.pts.slice().sort((a, b) => a.x - b.x);
      if (pts.length > 1) g += `<polyline points="${pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")}" fill="none" stroke="${s.color}" stroke-width="2.2"/>`;
      pts.forEach((p, i) => { g += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${i === pts.length - 1 ? 5 : 3.5}" fill="${p.color || s.color}" stroke="var(--surface)" stroke-width="1.5"><title>${esc(p.label || `${p.x}: ${p.y}`)}</title></circle>`; });
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || "chart")}">${g}</svg>`;
  }

  function hist(values, bins = 10, lo = 0, hi = 1, aria = "histogram") {
    const W = 420, H = 150, L = 30, B = 26, T = 8, c = new Array(bins).fill(0);
    values.forEach((v) => c[Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / (hi - lo) * bins)))]++);
    const m = Math.max(1, ...c), bw = (W - L - 6) / bins;
    let g = `<g class="grid"><line x1="${L}" x2="${W}" y1="${H - B}" y2="${H - B}"/></g>`;
    c.forEach((n, i) => { const h = (H - B - T) * n / m; g += `<rect x="${L + i * bw + 1}" y="${H - B - h}" width="${bw - 2}" height="${h}" rx="2" fill="var(--accent)" opacity="${0.45 + 0.55 * (i / bins)}"><title>${n}</title></rect>`; });
    for (let i = 0; i <= bins; i += Math.ceil(bins / 5)) g += `<text x="${L + i * bw}" y="${H - 8}" text-anchor="middle">${(lo + (hi - lo) * i / bins).toFixed(1)}</text>`;
    g += `<text x="${L - 6}" y="${T + 8}" text-anchor="end">${m}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${g}</svg>`;
  }

  return { gauge, line, hist, esc, catColor };
})();
