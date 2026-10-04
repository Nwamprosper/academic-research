"use client";

import { useState } from "react";
import type { PlanRow } from "@/lib/billing/plan-features";
import { PLANS_COPY } from "@/lib/copy/plans";
import { CheckIcon, LockIcon } from "./icons";
import { Badge, buttonClass, cx } from "./ui";
import { UpgradeButton } from "./upgrade-button";

export type PlanCardData = {
  id: string;
  name: string;
  tagline: string;
  current: boolean;
  popular: boolean;
  /** Formatted prices; null on Free. */
  monthly: string | null;
  semester: string | null;
  semesterMonthly: string | null;
  /** "Everything in Student, plus:" */
  lead: string | null;
  /** Shown in a row that adds nothing to the base plan. */
  sameAs: string | null;
  rows: PlanRow[];
};

type Period = "monthly" | "semester";

const C = PLANS_COPY;
/** Header, lead line, the seven rows and the button: aligned across cards with a subgrid from `md` up. */
const CARD_ROWS = "md:row-span-10";

/** Plan cards with a monthly / semester switch. Prices are display only until checkout arrives. */
export function PlanCards({ plans, saving, semesterMonths }: { plans: PlanCardData[]; saving: number; semesterMonths: number }) {
  const [period, setPeriod] = useState<Period>("monthly");
  const hasSemester = plans.some((p) => p.semester);

  return (
    <div>
      {hasSemester && (
        <div role="radiogroup" aria-label={C.billing.label} className="inline-flex rounded-xl border border-line bg-sunken p-1">
          {(["monthly", "semester"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={period === p}
              onClick={() => setPeriod(p)}
              className={cx(
                "inline-flex h-8 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors",
                period === p ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
              )}
            >
              {C.billing[p]}
              {p === "semester" && saving > 0 && <Badge tone="oa">{C.billing.save(saving)}</Badge>}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-3 md:gap-y-0">
        {plans.map((plan) => (
          <PlanCard key={plan.id} plan={plan} period={period} semesterMonths={semesterMonths} />
        ))}
      </div>
    </div>
  );
}

function PlanCard({ plan, period, semesterMonths }: { plan: PlanCardData; period: Period; semesterMonths: number }) {
  const titleId = `plan-${plan.id}`;
  const semester = period === "semester" && plan.semester;
  return (
    <section
      aria-labelledby={titleId}
      className={cx(
        "relative flex flex-col rounded-2xl border bg-surface p-5 shadow-soft md:grid md:grid-rows-subgrid md:gap-0",
        CARD_ROWS,
        plan.popular ? "border-2 border-accent ring-4 ring-accent/10" : "border-line",
      )}
    >
      <div className="pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={titleId} className="text-lg font-bold text-ink">
            {plan.name}
          </h2>
          {plan.popular && <Badge tone="accent">{C.mostPopular}</Badge>}
          {plan.current && <Badge>{C.current}</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted">{plan.tagline}</p>
        <div className="mt-4">
          {plan.monthly ? (
            <>
              <p>
                <span className="text-2xl font-bold tabular-nums text-ink">{semester ? plan.semester : plan.monthly}</span>{" "}
                <span className="text-sm text-muted">{semester ? C.perSemester : C.perMonth}</span>
              </p>
              <p className="mt-0.5 text-xs text-faint">
                {semester && plan.semesterMonthly ? `${C.semesterLength(semesterMonths)} · ${C.semesterMonthly(plan.semesterMonthly)}. ` : ""}
                {C.vat}
              </p>
            </>
          ) : (
            <>
              <p className="text-2xl font-bold text-ink">{C.free}</p>
              <p className="mt-0.5 text-xs text-faint">{C.freeForever}</p>
            </>
          )}
        </div>
      </div>

      <div className={plan.lead ? "pb-2" : undefined}>
        {plan.lead && <p className="text-sm font-semibold text-ink">{plan.lead}</p>}
      </div>

      {plan.rows.map((row) => (
        <div key={row.key} className="border-t border-line py-3">
          <h3 className="text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">{row.label}</h3>
          {row.items.length ? (
            <ul className="mt-1.5 space-y-1.5 text-sm">
              {row.items.map((item) => (
                <li key={item.text} className={cx("flex items-start gap-2", item.included ? "text-ink" : "text-faint")}>
                  {item.included ? (
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-oa" strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {item.text}
                    {!item.included && <span className="sr-only"> ({C.notIncluded})</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-muted">{plan.sameAs}</p>
          )}
        </div>
      ))}

      <div className="mt-auto pt-4 md:mt-0 md:self-end">
        {plan.current ? (
          <button type="button" disabled className={buttonClass("secondary", "md", "w-full")}>
            {C.current}
          </button>
        ) : plan.monthly ? (
          <UpgradeButton key={period} label={C.choose(plan.name)} notice={semester ? C.semesterComingSoon : C.comingSoon} />
        ) : null}
      </div>
    </section>
  );
}
