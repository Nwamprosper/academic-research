import Link from "next/link";
import { ArrowLeftIcon, CoinIcon } from "@/components/icons";
import { PlanCards, type PlanCardData } from "@/components/plan-cards";
import { Badge } from "@/components/ui";
import { getActionCosts, getAllPlans } from "@/lib/billing/config";
import { SEMESTER_MONTHS, type ActionId } from "@/lib/billing/defaults";
import { formatNaira } from "@/lib/billing/format";
import { basePlanOf, planRows, rowsBeyond, semesterSaving } from "@/lib/billing/plan-features";
import { COINS_COPY } from "@/lib/copy/coins";
import { PLANS_COPY, planName } from "@/lib/copy/plans";
import { requireUser } from "@/lib/session";

export const metadata = { title: PLANS_COPY.title };

const C = PLANS_COPY;

const COIN_GROUPS: { key: keyof typeof C.coins.groups; actions: ActionId[] }[] = [
  { key: "writing", actions: ["lit-review", "lit-review-short", "background", "it-report", "it-report-preview", "presentation", "rewrite", "qa"] },
  { key: "summaries", actions: ["summary-basic", "summary-detailed", "summary-academic"] },
  { key: "sources", actions: ["process-pdf", "read-image", "process-file"] },
  { key: "full", actions: ["full-project", "full-proposal", "full-paper", "full-dissertation", "full-thesis"] },
];

export default async function PlansPage() {
  const [user, plans, costs] = await Promise.all([requireUser(), getAllPlans(), getActionCosts()]);

  const rowsById = new Map(plans.map((p) => [p.id, planRows(p, plans)]));
  const cards: PlanCardData[] = plans.map((plan) => {
    const baseId = basePlanOf(plan.id);
    const rows = rowsById.get(plan.id)!;
    const baseRows = baseId ? rowsById.get(baseId) : undefined;
    return {
      id: plan.id,
      name: planName(plan.id),
      tagline: C.taglines[plan.id] ?? "",
      current: plan.id === user.plan,
      popular: plan.id === "student",
      monthly: plan.priceKobo > 0 ? formatNaira(plan.priceKobo) : null,
      semester: plan.semesterPriceKobo > 0 ? formatNaira(plan.semesterPriceKobo) : null,
      semesterMonthly: plan.semesterPriceKobo > 0 ? formatNaira(Math.round(plan.semesterPriceKobo / SEMESTER_MONTHS / 100) * 100) : null,
      lead: baseId ? C.everythingIn(planName(baseId)) : null,
      sameAs: baseId ? C.sameAs(planName(baseId)) : null,
      rows: baseRows ? rowsBeyond(rows, baseRows) : rows,
    };
  });
  const saving = Math.max(0, ...plans.map((p) => semesterSaving(p, SEMESTER_MONTHS)));
  const free = plans.find((p) => p.id === "free");

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <Link
        href="/account"
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]"
      >
        <ArrowLeftIcon className="size-4" />
        Account
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{C.title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">{C.subtitle}</p>

      <div className="mt-6">
        <PlanCards plans={cards} saving={saving} semesterMonths={SEMESTER_MONTHS} />
      </div>
      {free && free.weeklyTopUp > 0 && <p className="mt-3 text-xs text-faint">{C.weeklyRule}</p>}

      <section aria-labelledby="coin-costs" className="mt-10 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-7">
        <div className="flex items-center gap-2">
          <CoinIcon className="size-5 text-accent" />
          <h2 id="coin-costs" className="text-lg font-bold tracking-tight text-ink">
            {C.coins.title}
          </h2>
        </div>
        <p className="mt-1 max-w-2xl text-sm text-muted">{C.coins.intro}</p>
        <div className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {COIN_GROUPS.map((group) => (
            <div key={group.key}>
              <h3 className="text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">{C.coins.groups[group.key]}</h3>
              <dl className="mt-2 divide-y divide-line text-sm">
                {group.actions.map((action) => (
                  <div key={action} className="flex items-baseline justify-between gap-4 py-1.5">
                    <dt className="text-ink">{C.coins.actionLabels[action] ?? COINS_COPY.actionLabels[action] ?? action}</dt>
                    <dd className="shrink-0 tabular-nums text-muted">{costs[action] > 0 ? C.coins.cost(costs[action]) : C.coins.noCost}</dd>
                  </div>
                ))}
              </dl>
              {group.key === "full" && <p className="mt-2 text-xs leading-relaxed text-faint">{C.coins.fullNote}</p>}
            </div>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="top-ups"
        className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line bg-surface/60 p-5 sm:px-7"
      >
        <div>
          <h2 id="top-ups" className="text-base font-bold text-ink">
            {C.topUps.title}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{C.topUps.body}</p>
        </div>
        <Badge>{C.topUps.soon}</Badge>
      </section>
    </div>
  );
}
