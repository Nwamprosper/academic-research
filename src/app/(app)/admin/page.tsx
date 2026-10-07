import Link from "next/link";
import { BarList, LineChart, PairedBars } from "@/components/admin/charts";
import { PageHeader, Panel, RangeTabs, StatCard } from "@/components/admin/kit";
import { requireAdmin } from "@/lib/admin/access";
import { change, overview } from "@/lib/admin/metrics";
import { parseRange, shortDay } from "@/lib/admin/range";
import { formatMoney } from "@/lib/billing/format";
import { getPricing } from "@/lib/billing/config";
import { packageName } from "@/lib/copy/billing";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { cx } from "@/components/ui";

const O = ADMIN_COPY.overview;
const naira = (kobo: number) => formatMoney(Math.round(kobo / 100) * 100, "NGN");

function Delta({ value, invert = false }: { value: number | null; invert?: boolean }) {
  if (value === null) return <span>{O.noComparison}</span>;
  const good = invert ? value <= 0 : value >= 0;
  return <span className={good ? "text-oa" : "text-danger"}>{O.vsPrevious(value)}</span>;
}

export default async function AdminOverviewPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const range = parseRange(params.range);
  const [{ current: c, previous: p, series, mix, attention }, rules] = await Promise.all([overview(range), getPricing()]);
  const cost = c.apiKobo + c.feesKobo + c.hostingKobo;
  const labels = series.days.map(shortDay);

  return (
    <div className="space-y-5">
      <PageHeader title={ADMIN_COPY.nav.overview} body={O.body} actions={<RangeTabs path="/admin" params={params} current={range.id} />} />

      {attention.length > 0 && (
        <Panel title={O.attention}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {attention.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className={cx(
                    "flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors hover:border-line-strong",
                    item.tone === "bad" ? "border-danger/30 bg-danger-bg" : "border-line bg-sunken/40",
                  )}
                >
                  <span className="font-medium text-ink">{item.label}</span>
                  <span className={cx("font-bold tabular-nums", item.tone === "bad" ? "text-danger" : "text-paywall")}>{item.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={O.revenue} value={naira(c.revenueKobo)} hint={<Delta value={change(c.revenueKobo, p.revenueKobo)} />} href="/admin/orders" />
        <StatCard
          label={O.margin}
          value={c.marginPct === null ? "–" : `${c.marginPct}%`}
          tone={c.marginPct === null ? "neutral" : c.marginPct >= rules.marginTargetPct ? "good" : "bad"}
          hint={O.marginTarget(rules.marginTargetPct)}
          href="/admin/margin"
        />
        <StatCard label={O.apiCost} value={`$${c.apiUsd.toFixed(2)}`} hint={<Delta value={change(c.apiKobo, p.apiKobo)} invert />} href="/admin/margin" />
        <StatCard label={O.paidOrders} value={c.paidOrders.toLocaleString("en-GB")} hint={<Delta value={change(c.paidOrders, p.paidOrders)} />} href="/admin/orders" />
        <StatCard label={O.newUsers} value={c.newUsers.toLocaleString("en-GB")} hint={<Delta value={change(c.newUsers, p.newUsers)} />} href="/admin/users" />
        <StatCard label={O.payingUsers} value={c.payingUsers.toLocaleString("en-GB")} hint={O.conversion(c.newUsers ? Math.round((c.payingUsers / c.newUsers) * 100) : null)} />
        <StatCard label={O.failedPayments} value={c.failedPayments.toLocaleString("en-GB")} tone={c.failedPayments > 0 ? "warn" : "neutral"} href="/admin/orders?tab=failed" />
        <StatCard label={O.refunds} value={naira(c.refundsKobo)} hint={O.refundCount(c.refunds)} href="/admin/refunds" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={O.revenueVsCost}>
          <LineChart
            labels={labels}
            format={naira}
            series={[
              { label: O.revenue, values: series.revenueKobo, className: "stroke-accent" },
              { label: O.apiCost, values: series.apiKobo, className: "stroke-danger" },
            ]}
          />
          <p className="mt-3 text-xs text-muted">{O.costBreakdown(naira(c.apiKobo), naira(c.feesKobo), naira(c.hostingKobo), naira(cost))}</p>
        </Panel>
        <Panel title={O.coins}>
          <PairedBars
            labels={labels}
            a={{ label: O.coinsSold, values: series.coinsSold, className: "fill-accent" }}
            b={{ label: O.coinsSpent, values: series.coinsSpent, className: "fill-coin-gold" }}
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={O.packageMix}>
          <BarList format={naira} items={mix.map((m) => ({ label: packageName(m.packageId), value: m.revenueKobo, hint: O.orderCount(m.orders) }))} />
        </Panel>
        <Panel title={O.currencies}>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted">{O.naira}</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(c.revenueNgnKobo, "NGN")}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{O.dollars}</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(c.revenueUsdCents, "USD")}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{O.vat}</dt>
              <dd className="font-semibold tabular-nums">{naira(c.vatKobo)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{O.rate}</dt>
              <dd className="font-semibold tabular-nums">₦{rules.ngnPerUsd.toLocaleString("en-GB")} = $1</dd>
            </div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}
