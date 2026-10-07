import Link from "next/link";
import { BarList, LineChart } from "@/components/admin/charts";
import { ConfirmForm } from "@/components/admin/confirm-form";
import { AdminFlash } from "@/components/admin/flash";
import { DataTable, DetailList, Drawer, ExportLink, FilterTabs, hrefWith, PageHeader, Pager, Panel, RangeTabs, StatCard, StatusPill } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import { adminRefundAction, recheckPaymentAction, refulfilAction, renewalReminderAction } from "@/lib/actions/admin-orders";
import { requireAdmin } from "@/lib/admin/access";
import { maskEmail } from "@/lib/admin/mask";
import { failedInsights, listOrders, orderDetail, reconciliation, subscriptionsOverview } from "@/lib/admin/orders";
import { parseRange, shortDay } from "@/lib/admin/range";
import { formatMoney, formatResetDate, formatTransactionTime } from "@/lib/billing/format";
import { packageName } from "@/lib/copy/billing";
import { ADMIN_COPY } from "@/lib/copy/admin";

const A = ADMIN_COPY;
const O = A.orders;
const TABS = ["all", "reconcile", "failed", "plans"] as const;
const STATUSES = ["", "paid", "pending", "failed", "refunded", "cancelled"] as const;

type Params = { tab?: string; status?: string; q?: string; range?: string; page?: string; open?: string; msg?: string; error?: string };

const when = (d: Date | null | undefined) => (d ? formatTransactionTime(d.toISOString()) : "–");

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const params = await searchParams;
  const tab = (TABS as readonly string[]).includes(params.tab ?? "") ? (params.tab as (typeof TABS)[number]) : "all";
  const range = parseRange(params.range);
  const self = hrefWith("/admin/orders", params, {});
  const detail = params.open ? await orderDetail(params.open) : null;

  return (
    <div>
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader
        title={A.nav.orders}
        body={O.body}
        actions={
          <>
            {(tab === "all" || tab === "failed") && <RangeTabs path="/admin/orders" params={params} current={range.id} />}
            <ExportLink href={`/api/admin/export/orders?range=${range.id}`} />
          </>
        }
      />
      <div className="mb-4">
        <FilterTabs path="/admin/orders" params={{ range: params.range }} name="tab" current={tab} options={TABS.map((t) => ({ id: t, label: O.tabs[t] }))} />
      </div>

      {tab === "all" && <AllOrders params={params} range={range} />}
      {tab === "reconcile" && <Reconcile self={self} />}
      {tab === "failed" && <Failed range={range} />}
      {tab === "plans" && <Plans self={self} />}

      {detail && (
        <Drawer title={`${O.details} ${detail.id}`} closeHref={hrefWith("/admin/orders", params, { open: null })}>
          <Panel>
            <DetailList
              items={[
                [O.cols.status, <StatusPill key="s" status={detail.status} />],
                [O.cols.kind, detail.kind],
                [O.cols.account, detail.user ? <Link key="u" href={`/admin/users?open=${detail.user.id}`} className="hover:underline">{maskEmail(detail.user.email) || detail.user.id}</Link> : "–"],
                [O.cols.processor, detail.processor],
                [O.subtotal, formatMoney(detail.subtotalMinor, detail.currency)],
                [O.discount, formatMoney(detail.discountMinor, detail.currency)],
                [O.credit, formatMoney(detail.creditMinor, "NGN")],
                [O.vat, formatMoney(detail.vatMinor, detail.currency)],
                [O.total, formatMoney(detail.totalMinor, detail.currency)],
                [O.cols.coins, detail.coins.toLocaleString("en-GB")],
                [O.cols.created, when(detail.createdAt)],
                [O.paidAt, when(detail.paidAt)],
                [O.fulfilledAt, when(detail.fulfilledAt)],
                [O.refundedAt, when(detail.refundedAt)],
                ...(detail.group ? ([[O.group, <Link key="g" href={`/admin/groups?open=${detail.group.id}`} className="font-mono hover:underline">{detail.group.code}</Link>]] as [string, React.ReactNode][]) : []),
              ]}
            />
            <ul className="mt-3 space-y-1 text-xs text-muted">
              {(Array.isArray(detail.items) ? (detail.items as { packageId?: string; priceMinor?: number; coins?: number }[]) : []).map((item, i) => (
                <li key={i}>
                  {packageName(item.packageId ?? "")} · {formatMoney(item.priceMinor ?? 0, detail.currency)} · {(item.coins ?? 0).toLocaleString("en-GB")} coins
                </li>
              ))}
            </ul>
          </Panel>
          <div className="flex flex-wrap gap-2">
            {detail.status === "paid" && (
              <ConfirmForm action={adminRefundAction} label={O.refund} variant="danger" summary={O.refundSummary(formatMoney(detail.totalMinor, detail.currency))}>
                <input type="hidden" name="orderId" value={detail.id} />
                <input type="hidden" name="returnTo" value={self} />
              </ConfirmForm>
            )}
            {!detail.fulfilledAt && (detail.status === "paid" || detail.payments.some((p) => p.status === "success")) && (
              <ConfirmForm action={refulfilAction} label={O.refulfil} summary={O.refulfilSummary}>
                <input type="hidden" name="orderId" value={detail.id} />
                <input type="hidden" name="returnTo" value={self} />
              </ConfirmForm>
            )}
          </div>
          <Panel title={O.payments}>
            {detail.payments.length === 0 ? (
              <p className="text-sm text-muted">{O.none}</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {detail.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block font-mono text-xs">{p.reference}</span>
                      <span className="block text-xs text-muted">
                        {p.processor} · {formatMoney(p.amountMinor, p.currency)} · {p.channel ?? "–"} · {when(p.createdAt)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusPill status={p.status} />
                      {p.status === "pending" && (
                        <form action={recheckPaymentAction}>
                          <input type="hidden" name="paymentId" value={p.id} />
                          <input type="hidden" name="returnTo" value={self} />
                          <Button type="submit" size="sm" variant="secondary">
                            {O.recheck}
                          </Button>
                        </form>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={O.entitlements}>
            {detail.entitlements.length === 0 ? (
              <p className="text-sm text-muted">{O.none}</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {detail.entitlements.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3">
                    <span>
                      {packageName(e.packageId)} · {e.coinsGranted.toLocaleString("en-GB")} coins
                    </span>
                    <StatusPill status={e.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={O.ledgerRows}>
            {detail.ledger.length === 0 ? (
              <p className="text-sm text-muted">{O.none}</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {detail.ledger.map((r) => (
                  <li key={r.id} className="flex justify-between gap-3">
                    <span>
                      {r.action} · {r.reason} · {when(r.createdAt)}
                    </span>
                    <span className="font-semibold tabular-nums">{r.coins.toLocaleString("en-GB")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </Drawer>
      )}
    </div>
  );
}

async function AllOrders({ params, range }: { params: Params; range: ReturnType<typeof parseRange> }) {
  const status = (STATUSES as readonly string[]).includes(params.status ?? "") ? (params.status ?? "") : "";
  const q = (params.q ?? "").trim();
  const page = Math.max(1, Number(params.page) || 1);
  const { rows, hasNext } = await listOrders({ status, q, range, page });
  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs path="/admin/orders" params={params} name="status" current={status} options={STATUSES.map((s) => ({ id: s, label: O.statuses[s || "all"] }))} />
        <form method="get" className="flex gap-2">
          {params.range && <input type="hidden" name="range" value={params.range} />}
          <Input name="q" defaultValue={q} placeholder={O.search} aria-label={O.search} className="w-full sm:w-64" />
          <Button type="submit" variant="secondary">
            {A.ledger.find}
          </Button>
        </form>
      </div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => hrefWith("/admin/orders", params, { open: r.id })}
        columns={[
          { label: O.cols.order, primary: true, cell: (r) => <span className="font-mono text-xs">{r.id.slice(-10)}</span> },
          { label: O.cols.account, cell: (r) => maskEmail(r.user?.email) || "–" },
          { label: O.cols.kind, cell: (r) => r.kind },
          { label: O.cols.amount, align: "right", cell: (r) => formatMoney(r.totalMinor, r.currency) },
          { label: O.cols.coins, align: "right", hideOnMobile: true, cell: (r) => r.coins.toLocaleString("en-GB") },
          { label: O.cols.status, cell: (r) => <StatusPill status={r.status} /> },
          { label: O.cols.processor, hideOnMobile: true, cell: (r) => r.processor },
          { label: O.cols.created, cell: (r) => when(r.createdAt) },
        ]}
      />
      <Pager path="/admin/orders" params={params} page={page} hasNext={hasNext} />
    </>
  );
}

async function Reconcile({ self }: { self: string }) {
  const { pending, unfulfilled, mismatched } = await reconciliation();
  if (pending.length + unfulfilled.length + mismatched.length === 0) return <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{O.allClear}</p>;
  return (
    <div className="space-y-4">
      {pending.length > 0 && (
        <Panel title={O.pendingTitle}>
          <p className="mb-3 text-xs text-muted">{O.pendingBody}</p>
          <ul className="divide-y divide-line text-sm">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block font-mono text-xs">{p.reference}</span>
                  <span className="block text-xs text-muted">
                    {p.processor} · {formatMoney(p.amountMinor, p.currency)} · {when(p.createdAt)}
                  </span>
                </span>
                <form action={recheckPaymentAction}>
                  <input type="hidden" name="paymentId" value={p.id} />
                  <input type="hidden" name="returnTo" value={self} />
                  <Button type="submit" size="sm" variant="secondary">
                    {O.recheck}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {unfulfilled.length > 0 && (
        <Panel title={O.unfulfilledTitle}>
          <ul className="divide-y divide-line text-sm">
            {unfulfilled.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/admin/orders?tab=reconcile&open=${o.id}`} className="font-mono text-xs hover:underline">
                  {o.id} · {o.kind} · {formatMoney(o.totalMinor, o.currency)}
                </Link>
                <ConfirmForm action={refulfilAction} label={O.refulfil} summary={O.refulfilSummary}>
                  <input type="hidden" name="orderId" value={o.id} />
                  <input type="hidden" name="returnTo" value={self} />
                </ConfirmForm>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {mismatched.length > 0 && (
        <Panel title={O.mismatchTitle}>
          <ul className="divide-y divide-line text-sm">
            {mismatched.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/admin/orders?tab=reconcile&open=${p.orderId}`} className="font-mono text-xs hover:underline">
                  {p.reference} · {formatMoney(p.amountMinor, p.currency)}
                </Link>
                <span className="flex items-center gap-2">
                  <StatusPill status={p.order?.status ?? "unknown"} />
                  {p.orderId && (
                    <ConfirmForm action={refulfilAction} label={O.refulfil} summary={O.refulfilSummary}>
                      <input type="hidden" name="orderId" value={p.orderId} />
                      <input type="hidden" name="returnTo" value={self} />
                    </ConfirmForm>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

async function Failed({ range }: { range: ReturnType<typeof parseRange> }) {
  const f = await failedInsights(range);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label={O.failRate} value={f.failRate === null ? "–" : `${f.failRate}%`} tone={f.failRate !== null && f.failRate > 30 ? "bad" : "neutral"} />
        <StatCard label={O.failedCount} value={f.failed.toLocaleString("en-GB")} />
        <StatCard label={O.successCount} value={f.success.toLocaleString("en-GB")} />
      </div>
      <Panel title={O.failedDaily}>
        <LineChart labels={f.days.map(shortDay)} series={[{ label: O.failedCount, values: f.daily, className: "stroke-danger" }]} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={O.byProcessor}>
          <BarList items={f.byProcessor} />
        </Panel>
        <Panel title={O.byChannel}>
          <BarList items={f.byChannel} />
        </Panel>
      </div>
      {f.repeat.length > 0 && (
        <Panel title={O.repeat}>
          <ul className="space-y-1 text-sm">
            {f.repeat.map(([userId, n]) => (
              <li key={userId} className="flex justify-between gap-3">
                <Link href={`/admin/users?open=${userId}`} className="font-mono text-xs hover:underline">
                  {userId}
                </Link>
                <span className="tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

async function Plans({ self }: { self: string }) {
  const s = await subscriptionsOverview();
  const row = (sub: { id: string; packageId: string; currentPeriodEnd: Date | null; userId: string; user: { email: string | null } }) => (
    <li key={sub.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0">
        <Link href={`/admin/users?open=${sub.userId}`} className="block truncate font-medium hover:underline">
          {maskEmail(sub.user.email) || sub.userId}
        </Link>
        <span className="block text-xs text-muted">
          {packageName(sub.packageId)} · {O.renewsOn} {sub.currentPeriodEnd ? formatResetDate(sub.currentPeriodEnd.toISOString()) : "–"}
        </span>
      </span>
      <form action={renewalReminderAction}>
        <input type="hidden" name="subscriptionId" value={sub.id} />
        <input type="hidden" name="returnTo" value={self} />
        <Button type="submit" size="sm" variant="secondary">
          {O.remind}
        </Button>
      </form>
    </li>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label={O.plansActive} value={(s.counts.active ?? 0).toLocaleString("en-GB")} />
        <StatCard label={O.plansAttention} value={(s.counts.attention ?? 0).toLocaleString("en-GB")} tone={(s.counts.attention ?? 0) > 0 ? "warn" : "neutral"} />
        <StatCard label={O.plansCancelled} value={(s.counts.cancelled ?? 0).toLocaleString("en-GB")} />
      </div>
      <Panel title={O.attention}>{s.attention.length === 0 ? <p className="text-sm text-muted">{O.none}</p> : <ul className="divide-y divide-line text-sm">{s.attention.map(row)}</ul>}</Panel>
      <Panel title={O.renewing}>{s.renewing.length === 0 ? <p className="text-sm text-muted">{O.none}</p> : <ul className="divide-y divide-line text-sm">{s.renewing.map(row)}</ul>}</Panel>
    </div>
  );
}
