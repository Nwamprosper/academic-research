import Link from "next/link";
import { BillingActions } from "@/components/billing-actions";
import { ArrowLeftIcon } from "@/components/icons";
import { buttonClass, Card } from "@/components/ui";
import { formatMoney, formatResetDate, formatTransactionTime } from "@/lib/billing/format";
import { PRICING_HREF } from "@/lib/billing/links";
import { hasPaidEntitlement } from "@/lib/billing/orders";
import { BILLING_COPY, packageName } from "@/lib/copy/billing";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata = { title: BILLING_COPY.page.title };

const P = BILLING_COPY.page;

const backClass =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]";

/** What the user owns (packages, seats, monthly plan, top-ups), the monthly plan's renewal, and orders. */
export default async function BillingPage() {
  const user = await requireUser();
  const [entitlements, subscription, orders, canTopUp] = await Promise.all([
    db.entitlement.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.subscription.findFirst({ where: { userId: user.id, status: { in: ["active", "attention", "cancelled"] } }, orderBy: { startsAt: "desc" } }),
    db.order.findMany({ where: { userId: user.id, status: { not: "pending" } }, orderBy: { createdAt: "desc" }, take: 30 }),
    hasPaidEntitlement(user.id),
  ]);
  const endDate = subscription?.currentPeriodEnd ? formatResetDate(subscription.currentPeriodEnd.toISOString()) : null;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <Link href="/account" className={backClass}>
        <ArrowLeftIcon className="size-4" />
        {P.back}
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{P.title}</h1>
      <p className="mt-2 text-sm text-muted">{P.subtitle}</p>

      <section aria-labelledby="owned" className="mt-8">
        <h2 id="owned" className="text-base font-bold text-ink">
          {P.owned}
        </h2>
        <Card className="mt-3 p-0">
          {entitlements.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted">{P.ownedEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {entitlements.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">{packageName(e.packageId)}</span>
                    <span className="block text-xs text-faint">
                      {P.entitlementTypes[e.type] ?? e.type} · {e.coinsGranted.toLocaleString("en-GB")} coins · {formatTransactionTime(e.createdAt.toISOString())}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-muted">{P.entitlementStatuses[e.status] ?? e.status}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 border-t border-line px-5 py-4">
            <Link href={PRICING_HREF} className={buttonClass("primary", "sm")}>
              {P.buyMore}
            </Link>
            {canTopUp && (
              <Link href={`${PRICING_HREF}#top-ups`} className={buttonClass("secondary", "sm")}>
                {P.topUp}
              </Link>
            )}
          </div>
        </Card>
      </section>

      {subscription && (
        <section aria-labelledby="plan" className="mt-8">
          <h2 id="plan" className="text-base font-bold text-ink">
            {P.plan}
          </h2>
          <Card className="mt-3 space-y-3 px-5 py-4 text-sm">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-ink">{packageName(subscription.packageId)}</span>
              <span className="text-xs font-semibold text-muted">{P.statuses[subscription.status] ?? subscription.status}</span>
            </p>
            {endDate && (
              <p className="text-muted">
                {subscription.status === "cancelled" ? P.notRenewing(endDate) : `${P.renews} ${endDate}`}
              </p>
            )}
            {endDate && subscription.status !== "cancelled" && <BillingActions endDate={endDate} />}
          </Card>
        </section>
      )}

      <section aria-labelledby="orders" className="mt-8">
        <h2 id="orders" className="text-base font-bold text-ink">
          {P.orders}
        </h2>
        {orders.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{P.ordersEmpty}</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-faint">
                <tr className="border-b border-line">
                  <th className="px-4 py-2.5 font-medium">{P.columns.date}</th>
                  <th className="px-4 py-2.5 font-medium">{P.columns.order}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{P.columns.amount}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{P.columns.vat}</th>
                  <th className="px-4 py-2.5 font-medium">{P.columns.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((order) => {
                  const items = order.items as unknown as { packageId: string }[];
                  return (
                    <tr key={order.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted">{formatTransactionTime((order.paidAt ?? order.createdAt).toISOString())}</td>
                      <td className="px-4 py-2.5 text-ink">
                        {items.map((i) => packageName(i.packageId)).join(" + ")}
                        <span className="text-faint"> · {P.orderKinds[order.kind] ?? order.kind}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink">{formatMoney(order.totalMinor + order.creditMinor, order.currency)}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted">{formatMoney(order.vatMinor, order.currency)}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted">{P.orderStatuses[order.status] ?? order.status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-faint">{P.receipts}</p>
      </section>
    </div>
  );
}
