import Link from "next/link";
import { BarList } from "@/components/admin/charts";
import { DataTable, PageHeader, Panel, RangeTabs, StatCard, StatusPill } from "@/components/admin/kit";
import { WhatIf } from "@/components/admin/what-if";
import { requireAdmin } from "@/lib/admin/access";
import { usdToKobo } from "@/lib/admin/fees";
import { marginReport } from "@/lib/admin/margin";
import { maskEmail } from "@/lib/admin/mask";
import { totalsFor } from "@/lib/admin/metrics";
import { parseRange } from "@/lib/admin/range";
import { getPricing } from "@/lib/billing/config";
import { MODEL_PRICES_USD_PER_MTOK } from "@/lib/billing/defaults";
import { formatMoney } from "@/lib/billing/format";
import { packageName } from "@/lib/copy/billing";
import { ADMIN_COPY } from "@/lib/copy/admin";

const A = ADMIN_COPY;
const M = A.margin;
const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString("en-GB")}`;

export default async function AdminMarginPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const range = parseRange(params.range);
  const [report, totals, rules] = await Promise.all([marginReport(range), totalsFor(range.from, range.to), getPricing()]);
  const { actions, packages, whales, coins, models, caps } = report;
  const opusUsd = models.filter((m) => m.model.includes("opus")).reduce((s, m) => s + m.costUsd, 0);
  const allUsd = models.reduce((s, m) => s + m.costUsd, 0);
  const opus = MODEL_PRICES_USD_PER_MTOK.opus;
  const sonnet = MODEL_PRICES_USD_PER_MTOK.sonnet;
  const sonnetRatio = (sonnet.inputPerMTok + sonnet.outputPerMTok) / (opus.inputPerMTok + opus.outputPerMTok);
  const capLabel = (w: { spentUsd: number; capUsd: number | null; pct: number | null }) => (w.capUsd === null ? M.noCap(w.spentUsd.toFixed(2)) : M.capUse(w.spentUsd.toFixed(2), w.capUsd.toFixed(2), w.pct ?? 0));

  return (
    <div className="space-y-5">
      <PageHeader title={A.nav.margin} body={M.body} actions={<RangeTabs path="/admin/margin" params={params} current={range.id} />} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={A.overview.margin}
          value={totals.marginPct === null ? "–" : `${totals.marginPct}%`}
          tone={totals.marginPct === null ? "neutral" : totals.marginPct >= rules.marginTargetPct ? "good" : "bad"}
          hint={A.overview.marginTarget(rules.marginTargetPct)}
        />
        <StatCard label={M.costPerCoin} value={actions.costPerCoinKobo === null ? "–" : `₦${(actions.costPerCoinKobo / 100).toFixed(2)}`} hint={M.revenuePerCoin(`₦${(actions.revenuePerCoin / 100).toFixed(2)}`)} />
        <StatCard
          label={M.dailyCap}
          value={caps.daily.pct === null ? "–" : `${caps.daily.pct}%`}
          tone={(caps.daily.pct ?? 0) >= 100 ? "bad" : (caps.daily.pct ?? 0) >= 80 ? "warn" : "neutral"}
          hint={capLabel(caps.daily)}
          href="/admin/settings"
        />
        <StatCard
          label={M.monthlyCap}
          value={caps.monthly.pct === null ? "–" : `${caps.monthly.pct}%`}
          tone={(caps.monthly.pct ?? 0) >= 100 ? "bad" : (caps.monthly.pct ?? 0) >= 80 ? "warn" : "neutral"}
          hint={capLabel(caps.monthly)}
          href="/admin/settings"
        />
      </div>
      {caps.tripped && <p className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{M.capTripped(A.settings.capActions[caps.action] ?? caps.action)}</p>}

      <Panel title={M.whatIfTitle}>
        <WhatIf
          targetPct={rules.marginTargetPct}
          base={{
            revenueKobo: totals.revenueKobo,
            feesKobo: totals.feesKobo,
            hostingKobo: totals.hostingKobo,
            opusKobo: usdToKobo(opusUsd, rules.ngnPerUsd),
            otherModelKobo: usdToKobo(allUsd - opusUsd, rules.ngnPerUsd),
            sonnetRatio,
          }}
        />
      </Panel>

      <Panel title={M.perAction}>
        <DataTable
          rows={actions.rows}
          rowKey={(r) => r.action}
          columns={[
            { label: M.cols.action, primary: true, cell: (r) => <span className="font-mono text-xs">{r.action}</span> },
            { label: M.cols.runs, align: "right", cell: (r) => r.runs.toLocaleString("en-GB") },
            { label: M.cols.avgCoins, align: "right", cell: (r) => Math.round(r.avgCoins).toLocaleString("en-GB") },
            { label: M.cols.avgCost, align: "right", cell: (r) => (r.avgCostKobo === null ? "–" : `₦${(r.avgCostKobo / 100).toFixed(2)}`) },
            { label: M.cols.total, align: "right", hideOnMobile: true, cell: (r) => `$${r.costUsd.toFixed(2)}` },
            {
              label: M.cols.margin,
              align: "right",
              cell: (r) => (r.marginPct === null ? "–" : <span className={r.marginPct >= rules.marginTargetPct ? "text-oa" : "text-danger"}>{r.marginPct}%</span>),
            },
          ]}
        />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={M.perPackage}>
          <p className="mb-2 text-xs text-muted">{M.perPackageHint}</p>
          <ul className="divide-y divide-line text-sm">
            {packages.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{packageName(p.id)}</span>
                  <span className="block text-xs text-muted">
                    {formatMoney(p.priceMinor, p.currency)} · {p.coins.toLocaleString("en-GB")} coins · {M.fee(naira(p.feeKobo))}
                    {p.costKobo !== null ? ` · ${M.cost(naira(p.costKobo))}` : ""}
                  </span>
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${p.marginPct === null ? "text-muted" : p.marginPct >= rules.marginTargetPct ? "text-oa" : "text-danger"}`}>
                  {p.marginPct === null ? "–" : `${p.marginPct}%`}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={M.breakage}>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted">{A.ledgerExplorer.sold}</dt>
              <dd className="font-semibold tabular-nums">{coins.sold.toLocaleString("en-GB")}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{A.ledgerExplorer.spent}</dt>
              <dd className="font-semibold tabular-nums">{coins.spent.toLocaleString("en-GB")}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{A.ledgerExplorer.expired}</dt>
              <dd className="font-semibold tabular-nums">{coins.expired.toLocaleString("en-GB")}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{M.outstanding}</dt>
              <dd className="font-semibold tabular-nums">{coins.outstanding.toLocaleString("en-GB")}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-muted">{M.spendRate}</dt>
              <dd className="font-semibold tabular-nums">{coins.spendRate === null ? "–" : `${coins.spendRate}%`}</dd>
            </div>
          </dl>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={M.models}>
          <BarList format={(v) => `$${v.toFixed(2)}`} items={models.map((m) => ({ label: m.model, value: m.costUsd, hint: M.calls(m.calls) }))} />
        </Panel>
        <Panel title={M.whales}>
          {whales.length === 0 ? (
            <p className="text-sm text-muted">{A.noData}</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {whales.map((w) => (
                <li key={w.userId} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <Link href={`/admin/users?open=${w.userId}`} className="block truncate font-medium hover:underline">
                      {maskEmail(w.email) || w.userId}
                    </Link>
                    <span className="block text-xs text-muted">{M.whaleLine(naira(w.costKobo), naira(w.revenueKobo))}</span>
                  </span>
                  {w.ratio === null ? <StatusPill status="high" label={M.noRevenue} /> : <StatusPill status={w.ratio > 100 - rules.marginTargetPct ? "high" : "low"} label={`${w.ratio}%`} />}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
