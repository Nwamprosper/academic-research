import { quantile6 } from "./stats";

// Charts as standalone SVG (no scripts, no external references), drawn from computed data only.
// Stored chart data is compact: histograms as bins, box plots as five-number summaries, scatter plots
// capped at MAX_POINTS evenly spaced points.

export const MAX_POINTS = 1500;
const MAX_OUTLIERS = 40;

export type Bin = { from: number; to: number; count: number };
export type BoxSummary = { label: string; n: number; min: number; q1: number; median: number; q3: number; max: number; outliers: number[] };

export type ChartData =
  | { type: "bar"; title: string; xLabel: string; categories: string[]; series: { name: string; values: number[] }[] }
  | { type: "histogram"; title: string; xLabel: string; bins: Bin[] }
  | { type: "box"; title: string; yLabel: string; groups: BoxSummary[] }
  | { type: "scatter"; title: string; xLabel: string; yLabel: string; points: [number, number][]; line?: { intercept: number; slope: number } };

/** Sturges bins (5 to 30) over the range of the values. */
export function histogramBins(values: number[]): Bin[] {
  const x = values.filter(Number.isFinite);
  if (!x.length) return [];
  let min = Infinity;
  let max = -Infinity;
  for (const v of x) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === max) return [{ from: min - 0.5, to: max + 0.5, count: x.length }];
  const k = Math.max(5, Math.min(30, Math.ceil(Math.log2(x.length) + 1)));
  const width = (max - min) / k;
  const bins: Bin[] = Array.from({ length: k }, (_, i) => ({ from: min + i * width, to: min + (i + 1) * width, count: 0 }));
  for (const v of x) bins[Math.min(k - 1, Math.floor((v - min) / width))].count += 1;
  return bins;
}

/** Tukey box: whiskers to the furthest values within 1.5 × IQR, points beyond them as outliers. */
export function boxSummary(label: string, values: number[]): BoxSummary | null {
  const x = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!x.length) return null;
  const q1 = quantile6(x, 0.25);
  const q3 = quantile6(x, 0.75);
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr;
  const hi = q3 + 1.5 * iqr;
  const inside = x.filter((v) => v >= lo && v <= hi);
  return {
    label,
    n: x.length,
    min: inside[0] ?? x[0],
    q1,
    median: quantile6(x, 0.5),
    q3,
    max: inside[inside.length - 1] ?? x[x.length - 1],
    outliers: x.filter((v) => v < lo || v > hi).slice(0, MAX_OUTLIERS),
  };
}

export function samplePoints(points: [number, number][], max = MAX_POINTS): [number, number][] {
  if (points.length <= max) return points;
  const step = points.length / max;
  return Array.from({ length: max }, (_, i) => points[Math.floor(i * step)]);
}

// --- Drawing ---

const WIDTH = 640;
const HEIGHT = 400;
const M = { top: 40, right: 24, bottom: 72, left: 64 };
const PALETTE = ["#1f4e79", "#c55a11", "#548235", "#7f6000", "#7030a0", "#2e75b6", "#a5a5a5", "#bf9000"];
const FONT = `font-family="Arial, Helvetica, sans-serif"`;

export function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** About five round tick values covering [min, max]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5 && ticks.length < 20; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

function fmt(v: number): string {
  if (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0)) return v.toExponential(1);
  return Number(v.toPrecision(4)).toLocaleString("en-GB", { maximumFractionDigits: 3 });
}

type Scale = { min: number; max: number; to: (v: number) => number };

function linear(min: number, max: number, from: number, to: number): Scale {
  const span = max - min || 1;
  return { min, max, to: (v) => from + ((v - min) / span) * (to - from) };
}

function frame(title: string, body: string[]): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-label="${escapeXml(title)}">`,
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="#ffffff"/>`,
    `<text x="${WIDTH / 2}" y="24" text-anchor="middle" font-size="15" font-weight="bold" ${FONT} fill="#111">${escapeXml(clip(title, 80))}</text>`,
    ...body,
    `</svg>`,
  ].join("");
}

function yAxis(scale: Scale, ticks: number[], label: string): string[] {
  const out = [`<line x1="${M.left}" y1="${M.top}" x2="${M.left}" y2="${HEIGHT - M.bottom}" stroke="#333"/>`];
  for (const t of ticks) {
    const y = scale.to(t);
    if (y < M.top - 1 || y > HEIGHT - M.bottom + 1) continue;
    out.push(`<line x1="${M.left - 4}" y1="${y}" x2="${WIDTH - M.right}" y2="${y}" stroke="#e5e5e5"/>`);
    out.push(`<text x="${M.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" ${FONT} fill="#333">${escapeXml(fmt(t))}</text>`);
  }
  out.push(`<text transform="translate(16 ${(M.top + HEIGHT - M.bottom) / 2}) rotate(-90)" text-anchor="middle" font-size="12" ${FONT} fill="#111">${escapeXml(clip(label, 50))}</text>`);
  return out;
}

function xAxisLine(): string {
  return `<line x1="${M.left}" y1="${HEIGHT - M.bottom}" x2="${WIDTH - M.right}" y2="${HEIGHT - M.bottom}" stroke="#333"/>`;
}

function xLabelText(label: string): string {
  return `<text x="${(M.left + WIDTH - M.right) / 2}" y="${HEIGHT - 12}" text-anchor="middle" font-size="12" ${FONT} fill="#111">${escapeXml(clip(label, 70))}</text>`;
}

function categoryLabel(x: number, label: string, rotate: boolean): string {
  const y = HEIGHT - M.bottom + 16;
  return rotate
    ? `<text transform="translate(${x} ${y}) rotate(-30)" text-anchor="end" font-size="11" ${FONT} fill="#333">${escapeXml(clip(label, 18))}</text>`
    : `<text x="${x}" y="${y}" text-anchor="middle" font-size="11" ${FONT} fill="#333">${escapeXml(clip(label, 18))}</text>`;
}

function legend(names: string[]): string[] {
  if (names.length < 2) return [];
  return names.slice(0, 8).map((name, i) => {
    const x = M.left + 8 + (i % 4) * 140;
    const y = M.top + 4 + Math.floor(i / 4) * 16;
    return `<rect x="${x}" y="${y}" width="10" height="10" fill="${PALETTE[i % PALETTE.length]}"/><text x="${x + 14}" y="${y + 9}" font-size="11" ${FONT} fill="#333">${escapeXml(clip(name, 18))}</text>`;
  });
}

function bar(chart: Extract<ChartData, { type: "bar" }>): string {
  const all = chart.series.flatMap((s) => s.values);
  const ticks = niceTicks(0, Math.max(1, ...all));
  const y = linear(0, ticks[ticks.length - 1], HEIGHT - M.bottom, M.top + (chart.series.length > 1 ? 24 : 0));
  const plotW = WIDTH - M.left - M.right;
  const band = plotW / Math.max(1, chart.categories.length);
  const barW = (band * 0.75) / Math.max(1, chart.series.length);
  const rotate = chart.categories.length > 6 || chart.categories.some((c) => c.length > 10);
  const body = yAxis(y, ticks, chart.series.length === 1 ? chart.series[0].name : "Count");
  chart.categories.forEach((cat, i) => {
    const x0 = M.left + i * band + band * 0.125;
    chart.series.forEach((s, j) => {
      const v = s.values[i] ?? 0;
      const top = y.to(v);
      body.push(`<rect x="${x0 + j * barW}" y="${top}" width="${Math.max(1, barW - 2)}" height="${Math.max(0, HEIGHT - M.bottom - top)}" fill="${PALETTE[j % PALETTE.length]}"/>`);
    });
    body.push(categoryLabel(M.left + i * band + band / 2, cat, rotate));
  });
  body.push(xAxisLine(), xLabelText(chart.xLabel), ...legend(chart.series.map((s) => s.name)));
  return frame(chart.title, body);
}

function histogram(chart: Extract<ChartData, { type: "histogram" }>): string {
  const bins = chart.bins;
  if (!bins.length) return frame(chart.title, []);
  const ticksY = niceTicks(0, Math.max(1, ...bins.map((b) => b.count)));
  const y = linear(0, ticksY[ticksY.length - 1], HEIGHT - M.bottom, M.top);
  const x = linear(bins[0].from, bins[bins.length - 1].to, M.left, WIDTH - M.right);
  const body = yAxis(y, ticksY, "Frequency");
  for (const b of bins) {
    const top = y.to(b.count);
    body.push(`<rect x="${x.to(b.from)}" y="${top}" width="${Math.max(1, x.to(b.to) - x.to(b.from) - 1)}" height="${HEIGHT - M.bottom - top}" fill="${PALETTE[0]}"/>`);
  }
  for (const t of niceTicks(bins[0].from, bins[bins.length - 1].to)) {
    const px = x.to(t);
    if (px < M.left - 1 || px > WIDTH - M.right + 1) continue;
    body.push(categoryLabel(px, fmt(t), false));
  }
  body.push(xAxisLine(), xLabelText(chart.xLabel));
  return frame(chart.title, body);
}

function box(chart: Extract<ChartData, { type: "box" }>): string {
  const groups = chart.groups;
  if (!groups.length) return frame(chart.title, []);
  const lo = Math.min(...groups.map((g) => Math.min(g.min, ...g.outliers)));
  const hi = Math.max(...groups.map((g) => Math.max(g.max, ...g.outliers)));
  const ticks = niceTicks(lo, hi);
  const y = linear(Math.min(ticks[0], lo), Math.max(ticks[ticks.length - 1], hi), HEIGHT - M.bottom, M.top);
  const band = (WIDTH - M.left - M.right) / groups.length;
  const rotate = groups.length > 6 || groups.some((g) => g.label.length > 10);
  const body = yAxis(y, ticks, chart.yLabel);
  groups.forEach((g, i) => {
    const cx = M.left + band * (i + 0.5);
    const w = Math.min(60, band * 0.5);
    body.push(`<line x1="${cx}" y1="${y.to(g.min)}" x2="${cx}" y2="${y.to(g.max)}" stroke="#333"/>`);
    body.push(`<line x1="${cx - w / 4}" y1="${y.to(g.min)}" x2="${cx + w / 4}" y2="${y.to(g.min)}" stroke="#333"/>`);
    body.push(`<line x1="${cx - w / 4}" y1="${y.to(g.max)}" x2="${cx + w / 4}" y2="${y.to(g.max)}" stroke="#333"/>`);
    body.push(`<rect x="${cx - w / 2}" y="${y.to(g.q3)}" width="${w}" height="${Math.max(1, y.to(g.q1) - y.to(g.q3))}" fill="#dbe7f3" stroke="${PALETTE[0]}"/>`);
    body.push(`<line x1="${cx - w / 2}" y1="${y.to(g.median)}" x2="${cx + w / 2}" y2="${y.to(g.median)}" stroke="${PALETTE[1]}" stroke-width="2"/>`);
    for (const o of g.outliers) body.push(`<circle cx="${cx}" cy="${y.to(o)}" r="3" fill="none" stroke="#333"/>`);
    body.push(categoryLabel(cx, g.label, rotate));
  });
  body.push(xAxisLine());
  return frame(chart.title, body);
}

function scatter(chart: Extract<ChartData, { type: "scatter" }>): string {
  const pts = chart.points;
  if (!pts.length) return frame(chart.title, []);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const tx = niceTicks(Math.min(...xs), Math.max(...xs));
  const ty = niceTicks(Math.min(...ys), Math.max(...ys));
  const x = linear(Math.min(tx[0], ...xs), Math.max(tx[tx.length - 1], ...xs), M.left + 8, WIDTH - M.right);
  const y = linear(Math.min(ty[0], ...ys), Math.max(ty[ty.length - 1], ...ys), HEIGHT - M.bottom - 8, M.top);
  const body = yAxis(y, ty, chart.yLabel);
  for (const [a, b] of pts) body.push(`<circle cx="${x.to(a).toFixed(1)}" cy="${y.to(b).toFixed(1)}" r="3" fill="${PALETTE[0]}" fill-opacity="0.6"/>`);
  if (chart.line) {
    const { intercept, slope } = chart.line;
    body.push(`<line x1="${x.to(x.min)}" y1="${y.to(intercept + slope * x.min)}" x2="${x.to(x.max)}" y2="${y.to(intercept + slope * x.max)}" stroke="${PALETTE[1]}" stroke-width="2"/>`);
  }
  for (const t of tx) {
    const px = x.to(t);
    if (px < M.left - 1 || px > WIDTH - M.right + 1) continue;
    body.push(categoryLabel(px, fmt(t), false));
  }
  body.push(xAxisLine(), xLabelText(chart.xLabel));
  return frame(chart.title, body);
}

export const CHART_SIZE = { width: WIDTH, height: HEIGHT };

export function renderChart(chart: ChartData): string {
  switch (chart.type) {
    case "bar":
      return bar(chart);
    case "histogram":
      return histogram(chart);
    case "box":
      return box(chart);
    case "scatter":
      return scatter(chart);
  }
}
