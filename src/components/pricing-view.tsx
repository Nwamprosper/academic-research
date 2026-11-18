"use client";

import Link from "next/link";
import { useState } from "react";
import { setRegionAction } from "@/lib/actions/billing";
import { checkoutHref, GROUPS_HREF } from "@/lib/billing/links";
import { BILLING_COPY } from "@/lib/copy/billing";
import { CheckIcon, CoinIcon, LockIcon, UsersIcon } from "./icons";
import { Badge, buttonClass, cx } from "./ui";
import { UpgradeButton } from "./upgrade-button";

export type PricingPackage = { id: string; kind: "package" | "subscription" | "topup"; currency: "NGN" | "USD"; price: string; coins: number; owned: boolean };
export type CostLine = { label: string; coins: number };

const P = BILLING_COPY.pricing;

/**
 * The pricing page body: Nigeria (₦) or International ($), package cards with bundle selection, monthly
 * plans abroad, top-ups (once a package is owned), the group offer, Free, and how coins work.
 */
export function PricingView({
  initialRegion,
  packages,
  checkout,
  signedIn,
  canTopUp,
  bundlePct,
  group,
  freeCoins,
  vatOnUsd,
  costs,
}: {
  initialRegion: "NG" | "INTL";
  packages: PricingPackage[];
  checkout: { NGN: boolean; USD: boolean };
  signedIn: boolean;
  canTopUp: boolean;
  bundlePct: number;
  group: { pct: number; min: number; max: number };
  freeCoins: number;
  vatOnUsd: boolean;
  costs: CostLine[];
}) {
  const [region, setRegion] = useState(initialRegion);
  const [selected, setSelected] = useState<string[]>([]);
  const currency = region === "NG" ? "NGN" : "USD";
  const canPay = checkout[currency];
  const individual = packages.filter((p) => p.kind === "package" && p.currency === "NGN");
  const monthly = packages.filter((p) => p.kind === "subscription" && p.currency === currency);
  const topUps = packages.filter((p) => p.kind === "topup" && p.currency === currency);
  const vatNote = currency === "NGN" || vatOnUsd ? P.vat : P.noVat;

  const monthlySection = monthly.length ? (
        <section aria-labelledby="monthly" className="mt-6">
          <h2 id="monthly" className="text-lg font-bold tracking-tight text-ink">
            {P.monthlyTitle}
          </h2>
          <p className="mt-1 text-sm text-muted">{P.monthlyNote}</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {monthly.map((plan) => (
              <section key={plan.id} aria-labelledby={`plan-${plan.id}`} className="flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-soft">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={`plan-${plan.id}`} className="text-lg font-bold text-ink">
                    {P.names[plan.id] ?? plan.id}
                  </h3>
                  {plan.owned && <Badge>{P.current}</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted">{P.taglines[plan.id]}</p>
                <p className="mt-4">
                  <span className="text-2xl font-bold tabular-nums text-ink">{plan.price}</span> <span className="text-sm text-muted">{P.perMonth}</span>
                </p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <CoinIcon className="size-4" />
                  {P.coins(plan.coins.toLocaleString("en-GB"))}
                </p>
                <p className="mt-0.5 text-xs text-faint">{P.noVat}</p>
                <div className="mt-auto pt-5">
                  {canPay && !plan.owned ? (
                    <Link href={signIn(checkoutHref([plan.id]))} className={buttonClass("primary", "md", "w-full")}>
                      {P.subscribe}
                    </Link>
                  ) : (
                    <UpgradeButton plan={plan.id} label={P.subscribe} checkout={false} />
                  )}
                </div>
              </section>
            ))}
          </div>
        </section>
  ) : null;

  function switchRegion(next: "NG" | "INTL") {
    setRegion(next);
    setSelected([]);
    if (signedIn) setRegionAction(next).catch(() => {});
  }

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  const signIn = (href: string) => (signedIn ? href : `/login?next=${encodeURIComponent(href)}`);

  return (
    <div>
      <div role="radiogroup" aria-label={P.regionLabel} className="inline-flex rounded-xl border border-line bg-sunken p-1">
        {(["NG", "INTL"] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={region === r}
            onClick={() => switchRegion(r)}
            className={cx("inline-flex h-11 items-center rounded-lg px-4 sm:h-9 text-sm font-semibold transition-colors", region === r ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}
          >
            {P.regions[r]}
          </button>
        ))}
      </div>

      {region === "NG" ? (
        <section aria-labelledby="packages" className="mt-6">
          <h2 id="packages" className="text-lg font-bold tracking-tight text-ink">
            {P.packagesTitle}
          </h2>
          <p className="mt-1 text-sm text-muted">{P.packagesNote}</p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {individual.map((pkg) => {
              const isSelected = selected.includes(pkg.id);
              return (
                <section
                  key={pkg.id}
                  aria-labelledby={`pkg-${pkg.id}`}
                  className={cx("flex flex-col rounded-2xl border bg-surface p-5 shadow-soft", isSelected ? "border-2 border-accent ring-4 ring-accent/10" : "border-line")}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 id={`pkg-${pkg.id}`} className="text-lg font-bold text-ink">
                      {P.names[pkg.id] ?? pkg.id}
                    </h3>
                    {pkg.owned && <Badge>{P.current}</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-muted">{P.taglines[pkg.id]}</p>
                  <p className="mt-4">
                    <span className="text-2xl font-bold tabular-nums text-ink">{pkg.price}</span> <span className="text-sm text-muted">{P.oneTime}</span>
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                    <CoinIcon className="size-4" />
                    {P.coins(pkg.coins.toLocaleString("en-GB"))}
                  </p>
                  <p className="mt-0.5 text-xs text-faint">{vatNote}</p>
                  <div className="mt-auto space-y-2 pt-5">
                    {canPay ? (
                      <Link href={signIn(checkoutHref([pkg.id]))} className={buttonClass("primary", "md", "w-full")}>
                        {P.buy}
                      </Link>
                    ) : (
                      <UpgradeButton plan={pkg.id} checkout={false} />
                    )}
                    <button type="button" aria-pressed={isSelected} onClick={() => toggle(pkg.id)} className={buttonClass("secondary", "sm", "w-full")}>
                      {isSelected && <CheckIcon className="size-3.5" strokeWidth={2.4} />}
                      {isSelected ? P.selected : P.select}
                    </button>
                  </div>
                </section>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5 shadow-soft">
            <div>
              <h3 className="text-base font-bold text-ink">{P.bundleTitle}</h3>
              <p className="mt-0.5 text-sm text-muted">{P.bundleBody(bundlePct)}</p>
            </div>
            {selected.length >= 2 && canPay ? (
              <Link href={signIn(checkoutHref(selected))} className={buttonClass("primary", "md")}>
                {P.bundleCta(selected.length)}
              </Link>
            ) : (
              <button type="button" disabled className={buttonClass("secondary", "md")}>
                {P.bundleCta(selected.length)}
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5 shadow-soft">
            <div className="flex items-start gap-3">
              <UsersIcon className="mt-0.5 size-5 shrink-0 text-accent" />
              <div>
                <h3 className="text-base font-bold text-ink">{P.groupTitle}</h3>
                <p className="mt-0.5 text-sm text-muted">{P.groupBody(group.pct, group.min, group.max)}</p>
              </div>
            </div>
            <Link href={signIn(GROUPS_HREF)} className={buttonClass("secondary", "md")}>
              {P.groupCta}
            </Link>
          </div>
          {monthlySection}
        </section>
      ) : (
        monthlySection
      )}

      <section aria-labelledby="top-ups-title" id="top-ups" className="mt-8 scroll-mt-20 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <h2 id="top-ups-title" className="text-base font-bold text-ink">
          {P.topUpsTitle}
        </h2>
        <p className="mt-0.5 text-sm text-muted">{P.topUpsBody}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {topUps.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
              <span>
                <span className="block text-sm font-semibold text-ink">{t.price}</span>
                <span className="block text-xs text-muted">{P.coins(t.coins.toLocaleString("en-GB"))}</span>
              </span>
              {canTopUp && canPay ? (
                <Link href={checkoutHref([t.id])} className={buttonClass("secondary", "sm")}>
                  {P.buy}
                </Link>
              ) : (
                <LockIcon className="size-4 text-faint" aria-label={P.topUpLocked} />
              )}
            </div>
          ))}
        </div>
        {!canTopUp && <p className="mt-3 text-xs text-faint">{P.topUpLocked}</p>}
      </section>

      <section aria-labelledby="free" className="mt-4 rounded-2xl border border-dashed border-line bg-surface/60 p-5 sm:px-6">
        <h2 id="free" className="text-base font-bold text-ink">
          {P.freeTitle}
        </h2>
        <p className="mt-0.5 text-sm text-muted">{P.freeBody(freeCoins)}</p>
      </section>

      <p className="mt-4 flex items-start gap-2 rounded-2xl border border-line bg-surface p-5 text-sm text-ink shadow-soft sm:px-6">
        <CheckIcon className="mt-0.5 size-4 shrink-0 text-oa" strokeWidth={2.2} />
        {P.everyPackage}
      </p>

      <section aria-labelledby="how-coins-title" id="how-coins" className="mt-8 scroll-mt-20 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-7">
        <div className="flex items-center gap-2">
          <CoinIcon className="size-5" />
          <h2 id="how-coins-title" className="text-lg font-bold tracking-tight text-ink">
            {BILLING_COPY.howCoins.title}
          </h2>
        </div>
        <ul className="mt-3 space-y-2 text-sm text-ink">
          {BILLING_COPY.howCoins.points.map((point) => (
            <li key={point} className="flex items-start gap-2">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-oa" strokeWidth={2.2} />
              {point}
            </li>
          ))}
        </ul>
        <h3 className="mt-6 text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">{BILLING_COPY.howCoins.costsTitle}</h3>
        <dl className="mt-2 grid gap-x-8 divide-y divide-line text-sm sm:grid-cols-2 sm:divide-y-0">
          {costs.map((c) => (
            <div key={c.label} className="flex items-baseline justify-between gap-4 py-1.5 sm:border-b sm:border-line">
              <dt className="text-ink">{c.label}</dt>
              <dd className="shrink-0 tabular-nums text-muted">{c.coins > 0 ? `${c.coins.toLocaleString("en-GB")} coins` : "Free"}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
