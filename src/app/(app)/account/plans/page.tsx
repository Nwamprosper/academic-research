import Link from "next/link";
import { ArrowLeftIcon, CheckIcon } from "@/components/icons";
import { Badge, cx } from "@/components/ui";
import { UpgradeButton } from "@/components/upgrade-button";
import { getAllPlans } from "@/lib/billing/config";
import { formatNaira } from "@/lib/billing/format";
import { planFeatures as features } from "@/lib/billing/plan-features";
import { PLANS_COPY, planName } from "@/lib/copy/plans";
import { requireUser } from "@/lib/session";

export const metadata = { title: PLANS_COPY.title };

export default async function PlansPage() {
  const [user, plans] = await Promise.all([requireUser(), getAllPlans()]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <Link href="/account" className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink">
        <ArrowLeftIcon className="size-4" />
        Account
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{PLANS_COPY.title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">{PLANS_COPY.subtitle}</p>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const current = plan.id === user.plan;
          return (
            <section
              key={plan.id}
              aria-labelledby={`plan-${plan.id}`}
              className={cx(
                "flex flex-col rounded-2xl border bg-surface p-5 shadow-soft",
                current ? "border-accent ring-4 ring-accent/10" : "border-line",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id={`plan-${plan.id}`} className="text-lg font-bold text-ink">
                  {planName(plan.id)}
                </h2>
                {current && <Badge tone="accent">{PLANS_COPY.current}</Badge>}
              </div>
              <p className="mt-1 text-sm text-muted">{PLANS_COPY.taglines[plan.id]}</p>
              <p className="mt-4">
                {plan.priceKobo > 0 ? (
                  <>
                    <span className="text-2xl font-bold tabular-nums text-ink">{formatNaira(plan.priceKobo)}</span>{" "}
                    <span className="text-sm text-muted">{PLANS_COPY.perMonth}</span>
                  </>
                ) : (
                  <span className="text-2xl font-bold text-ink">{PLANS_COPY.free}</span>
                )}
              </p>
              {plan.priceKobo > 0 && <p className="mt-0.5 text-xs text-faint">{PLANS_COPY.vat}</p>}
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {features(plan).map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-ink">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-oa" strokeWidth={2.2} />
                    {feature}
                  </li>
                ))}
              </ul>
              {!current && plan.priceKobo > 0 && (
                <div className="mt-6">
                  <UpgradeButton />
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
