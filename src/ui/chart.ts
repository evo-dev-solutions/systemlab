// Minimal responsive SVG line chart (no dependencies). Values are simulated metrics.
export interface Series {
  values: number[];
  cls: string;
  label: string;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

export function lineChart(
  series: Series[],
  opts: { width?: number; height?: number; title: string; fmt?: (n: number) => string; xLabel?: (i: number) => string },
): string {
  const W = opts.width ?? 520;
  const H = opts.height ?? 160;
  const pad = { l: 44, r: 10, t: 10, b: 22 };
  const n = Math.max(2, ...series.map((s) => s.values.length));
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const fmt = opts.fmt ?? ((v: number) => String(Math.round(v)));
  const x = (i: number): number => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const y = (v: number): number => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const grid = [0, 0.5, 1]
    .map(
      (f) =>
        `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(max * f)}" y2="${y(max * f)}" class="c-grid"/><text x="${pad.l - 6}" y="${y(max * f) + 4}" text-anchor="end" class="c-axis">${esc(fmt(max * f))}</text>`,
    )
    .join('');
  const xl = opts.xLabel
    ? [0, Math.floor((n - 1) / 2), n - 1]
        .map((i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" class="c-axis">${esc(opts.xLabel!(i))}</text>`)
        .join('')
    : '';
  const lines = series
    .map((s) => {
      if (!s.values.length) return '';
      const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
      return `<path d="${d}" class="c-line ${s.cls}"><title>${esc(s.label)}</title></path>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(opts.title)}" preserveAspectRatio="none">${grid}${xl}${lines}</svg>`;
}

export function sparkline(values: number[], cls: string, w = 120, h = 28): string {
  if (values.length < 2) return `<svg viewBox="0 0 ${w} ${h}" class="spark" aria-hidden="true"></svg>`;
  const max = Math.max(1e-9, ...values);
  const d = values
    .map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`)
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="spark ${cls}" aria-hidden="true" preserveAspectRatio="none"><path d="${d}"/></svg>`;
}
