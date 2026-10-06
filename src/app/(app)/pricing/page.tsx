import { PricingView, type CostLine } from "@/components/pricing-view";
import { getActionCosts, getPackages, getPlanConfig, getPricing } from "@/lib/billing/config";
import type { ActionId } from "@/lib/billing/defaults";
import { formatMoney } from "@/lib/billing/format";
import { hasPaidEntitlement, processorsFor } from "@/lib/billing/orders";
import { BILLING_COPY } from "@/lib/copy/billing";
import { COINS_COPY } from "@/lib/copy/coins";
import { db } from "@/lib/db";
import { regionFromCountry, requestContext } from "@/lib/security/request";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: BILLING_COPY.pricing.title };

const COST_ACTIONS: ActionId[] = [
  "full-project",
  "full-paper",
  "it-report",
  "lit-review",
  "lit-review-short",
  "background",
  "presentation",
  "rewrite",
  "summary-basic",
  "read-image",
  "search",
  "process-pdf",
];

export default async function PricingPage() {
  const [user, packages, pricing, costs, free, ctx] = await Promise.all([
    getCurrentUser(),
    getPackages(),
    getPricing(),
    getActionCosts(),
    getPlanConfig("free"),
    requestContext(),
  ]);
  const [owned, canTopUp] = user
    ? await Promise.all([
        db.entitlement.findMany({ where: { userId: user.id, status: "active" }, select: { packageId: true } }),
        hasPaidEntitlement(user.id),
      ])
    : [[], false];
  const ownedIds = new Set(owned.map((e) => e.packageId));
  const region = user?.region === "NG" || user?.region === "INTL" ? user.region : regionFromCountry(ctx.country);
  const costLines: CostLine[] = COST_ACTIONS.map((action) => ({ label: COINS_COPY.actionLabels[action] ?? action, coins: costs[action] ?? 0 }));

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{BILLING_COPY.pricing.title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">{BILLING_COPY.pricing.subtitle}</p>
      <div className="mt-6">
        <PricingView
          initialRegion={region}
          packages={packages.map((p) => ({
            id: p.id,
            kind: p.kind,
            currency: p.currency,
            price: formatMoney(p.priceMinor, p.currency),
            coins: p.coins,
            owned: p.kind !== "topup" && ownedIds.has(p.id),
          }))}
          checkout={{ NGN: processorsFor("NGN").length > 0, USD: processorsFor("USD").length > 0 }}
          signedIn={user != null}
          canTopUp={canTopUp}
          bundlePct={pricing.bundleDiscountPct}
          group={{ pct: pricing.groupSeatPct, min: pricing.groupMinMembers, max: pricing.groupMaxMembers }}
          freeCoins={free.freeWallet ?? 0}
          vatOnUsd={pricing.vatOnUsd}
          costs={costLines}
        />
      </div>
    </div>
  );
}
