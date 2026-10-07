"use client";

import { useState } from "react";
import { ADMIN_COPY } from "@/lib/copy/admin";

const W = ADMIN_COPY.margin.whatIf;

export type WhatIfBase = {
  revenueKobo: number;
  feesKobo: number;
  hostingKobo: number;
  opusKobo: number;
  otherModelKobo: number;
  /** Cost of the same work on sonnet relative to opus (e.g. 0.5). */
  sonnetRatio: number;
};

function naira(kobo: number) {
  return `₦${Math.round(kobo / 100).toLocaleString("en-GB")}`;
}

function Slider({ id, label, value, min, max, step, suffix, onChange }: { id: string; label: string; value: number; min: number; max: number; step: number; suffix: string; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex justify-between text-xs">
        <label htmlFor={id} className="font-medium text-ink">
          {label}
        </label>
        <span className="tabular-nums text-muted">
          {value > 0 && suffix === "%" && id !== "route" ? "+" : ""}
          {value}
          {suffix}
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-accent" />
    </div>
  );
}

/** Projects the period's margin under different prices, volumes and model routing. Nothing is saved. */
export function WhatIf({ base, targetPct }: { base: WhatIfBase; targetPct: number }) {
  const [price, setPrice] = useState(0);
  const [volume, setVolume] = useState(0);
  const [route, setRoute] = useState(0);

  const v = 1 + volume / 100;
  const revenue = base.revenueKobo * (1 + price / 100) * v;
  const moved = base.opusKobo * (route / 100);
  const models = (base.opusKobo - moved + moved * base.sonnetRatio + base.otherModelKobo) * v;
  const fees = base.feesKobo * (1 + price / 100) * v;
  const cost = models + fees + base.hostingKobo;
  const margin = revenue > 0 ? Math.round(((revenue - cost) / revenue) * 1000) / 10 : null;

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-4">
        <Slider id="price" label={W.price} value={price} min={-30} max={50} step={5} suffix="%" onChange={setPrice} />
        <Slider id="volume" label={W.volume} value={volume} min={-50} max={200} step={10} suffix="%" onChange={setVolume} />
        <Slider id="route" label={W.route} value={route} min={0} max={100} step={10} suffix="%" onChange={setRoute} />
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">{W.revenue}</dt>
          <dd className="font-semibold tabular-nums">{naira(revenue)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{W.models}</dt>
          <dd className="font-semibold tabular-nums">{naira(models)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{W.other}</dt>
          <dd className="font-semibold tabular-nums">{naira(fees + base.hostingKobo)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{W.margin}</dt>
          <dd className={`text-xl font-bold tabular-nums ${margin === null ? "text-ink" : margin >= targetPct ? "text-oa" : "text-danger"}`}>{margin === null ? "–" : `${margin}%`}</dd>
        </div>
        <p className="col-span-2 text-xs text-muted">{W.note}</p>
      </dl>
    </div>
  );
}
