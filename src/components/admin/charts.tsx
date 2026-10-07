import { ADMIN_COPY } from "@/lib/copy/admin";

/** Small dependency-free SVG charts for the admin area. Colours follow the theme tokens. */

export type Series = { label: string; values: number[]; className: string };

const W = 600;
const H = 180;
const PAD = 4;

function scale(max: number) {
  return (v: number) => H - PAD - (max === 0 ? 0 : (v / max) * (H - PAD * 2));
}

export function LineChart({ series, labels, format = (v) => v.toLocaleString("en-GB") }: { series: Series[]; labels: string[]; format?: (v: number) => string }) {
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  if (labels.length === 0 || max === 0) return <p className="py-10 text-center text-sm text-muted">{ADMIN_COPY.noData}</p>;
  const y = scale(max);
  const x = (i: number) => (labels.length === 1 ? W / 2 : (i / (labels.length - 1)) * W);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label={series.map((s) => s.label).join(", ")}>
        <line x1={0} x2={W} y1={H - PAD} y2={H - PAD} className="stroke-line" strokeWidth={1} />
        {series.map((s) => (
          <polyline
            key={s.label}
            fill="none"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            className={s.className}
            points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
          />
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{labels[0]}</span>
        <span className="flex flex-wrap gap-3">
          {series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5">
              <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden>
                <line x1={0} x2={10} y1={5} y2={5} strokeWidth={4} className={s.className} />
              </svg>
              {s.label}: {format(s.values.reduce((a, b) => a + b, 0))}
            </span>
          ))}
        </span>
        <span>{labels[labels.length - 1]}</span>
      </figcaption>
    </figure>
  );
}

export function BarList({ items, format = (v) => v.toLocaleString("en-GB") }: { items: { label: string; value: number; hint?: string }[]; format?: (v: number) => string }) {
  const max = Math.max(0, ...items.map((i) => i.value));
  if (items.length === 0 || max === 0) return <p className="py-6 text-center text-sm text-muted">{ADMIN_COPY.noData}</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.label}>
          <div className="flex justify-between gap-3 text-xs">
            <span className="truncate font-medium text-ink">{item.label}</span>
            <span className="shrink-0 tabular-nums text-muted">
              {format(item.value)}
              {item.hint ? ` · ${item.hint}` : ""}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Two bars per day (for example coins sold against coins spent). */
export function PairedBars({ labels, a, b }: { labels: string[]; a: Series; b: Series }) {
  const max = Math.max(0, ...a.values, ...b.values);
  if (labels.length === 0 || max === 0) return <p className="py-10 text-center text-sm text-muted">{ADMIN_COPY.noData}</p>;
  const y = scale(max);
  const slot = W / labels.length;
  const bw = Math.max(1, slot * 0.35);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label={`${a.label}, ${b.label}`}>
        {labels.map((label, i) => (
          <g key={label}>
            <rect x={i * slot + slot * 0.1} y={y(a.values[i] ?? 0)} width={bw} height={H - PAD - y(a.values[i] ?? 0)} className={a.className} />
            <rect x={i * slot + slot * 0.1 + bw} y={y(b.values[i] ?? 0)} width={bw} height={H - PAD - y(b.values[i] ?? 0)} className={b.className} />
          </g>
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
        {[a, b].map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden>
              <rect width={10} height={10} className={s.className} />
            </svg>
            {s.label}: {s.values.reduce((x, v) => x + v, 0).toLocaleString("en-GB")}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function Sparkline({ values, className = "stroke-accent" }: { values: number[]; className?: string }) {
  const max = Math.max(0, ...values);
  if (values.length < 2 || max === 0) return null;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - (v / max) * 28}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full" aria-hidden>
      <polyline fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className={className} points={pts} />
    </svg>
  );
}
