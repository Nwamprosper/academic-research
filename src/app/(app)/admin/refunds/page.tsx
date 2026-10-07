import Link from "next/link";
import { ConfirmForm } from "@/components/admin/confirm-form";
import { AdminFlash } from "@/components/admin/flash";
import { DataTable, hrefWith, PageHeader, Panel, RangeTabs, StatCard } from "@/components/admin/kit";
import { adminRefundAction } from "@/lib/actions/admin-orders";
import { requireAdmin } from "@/lib/admin/access";
import { maskEmail } from "@/lib/admin/mask";
import { msAgo, parseRange } from "@/lib/admin/range";
import { getPricing } from "@/lib/billing/config";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";

const A = ADMIN_COPY;
const R = A.refunds;
const O = A.orders;
const DAY_MS = 86_400_000;

type Params = { range?: string; msg?: string; error?: string };
const when = (d: Date | null | undefined) => (d ? formatTransactionTime(d.toISOString()) : "–");

export default async function AdminRefundsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const params = await searchParams;
  const range = parseRange(params.range);
  const rules = await getPricing();
  const windowStart = msAgo(rules.refundWindowDays * DAY_MS);
  const self = hrefWith("/admin/refunds", params, {});
  const select = { id: true, kind: true, totalMinor: true, currency: true, paidAt: true, refundedAt: true, user: { select: { id: true, email: true } } } as const;

  const [refunded, eligible, seats] = await Promise.all([
    db.order.findMany({ where: { status: "refunded", refundedAt: { gte: range.from, lte: range.to } }, orderBy: { refundedAt: "desc" }, take: 200, select }),
    db.order.findMany({ where: { status: "paid", paidAt: { gte: windowStart }, processor: { not: "credit" } }, orderBy: { paidAt: "desc" }, take: 100, select }),
    db.groupSeat.findMany({
      where: { status: "paid", orderId: { not: null }, group: { status: "expired", expiresAt: { gte: windowStart } } },
      take: 100,
      select: { id: true, seatId: true, orderId: true, userId: true, group: { select: { code: true, expiresAt: true } } },
    }),
  ]);
  const total = refunded.reduce((s, o) => s + (o.currency === "USD" ? o.totalMinor * rules.ngnPerUsd : o.totalMinor), 0);

  const refundButton = (orderId: string, amount: string) => (
    <ConfirmForm action={adminRefundAction} label={O.refund} variant="danger" summary={O.refundSummary(amount)}>
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="returnTo" value={self} />
    </ConfirmForm>
  );

  return (
    <div className="space-y-4">
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader title={A.nav.refunds} body={R.body} actions={<RangeTabs path="/admin/refunds" params={params} current={range.id} />} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label={R.total} value={formatMoney(total, "NGN")} hint={O.statuses.refunded} />
        <StatCard label={R.refunded} value={refunded.length.toLocaleString("en-GB")} />
        <StatCard label={R.eligible} value={eligible.length.toLocaleString("en-GB")} />
      </div>

      {seats.length > 0 && (
        <Panel title={R.seatRequests}>
          <p className="mb-3 text-xs text-muted">{R.seatBody}</p>
          <ul className="divide-y divide-line text-sm">
            {seats.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/admin/users?open=${s.userId}`} className="font-mono text-xs hover:underline">
                  {s.group.code} · {s.seatId}
                </Link>
                {s.orderId && refundButton(s.orderId, R.seatPrice)}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title={R.eligible}>
        <DataTable
          rows={eligible}
          rowKey={(r) => r.id}
          rowHref={(r) => `/admin/orders?open=${r.id}`}
          columns={[
            { label: O.cols.order, primary: true, cell: (r) => <span className="font-mono text-xs">{r.id.slice(-10)}</span> },
            { label: O.cols.account, cell: (r) => maskEmail(r.user?.email) || "–" },
            { label: O.cols.kind, cell: (r) => r.kind },
            { label: O.cols.amount, align: "right", cell: (r) => formatMoney(r.totalMinor, r.currency) },
            { label: O.paidAt, cell: (r) => when(r.paidAt) },
            { label: "", cell: (r) => refundButton(r.id, formatMoney(r.totalMinor, r.currency)) },
          ]}
        />
      </Panel>

      <Panel title={R.refunded}>
        <DataTable
          rows={refunded}
          rowKey={(r) => r.id}
          rowHref={(r) => `/admin/orders?open=${r.id}`}
          columns={[
            { label: O.cols.order, primary: true, cell: (r) => <span className="font-mono text-xs">{r.id.slice(-10)}</span> },
            { label: O.cols.account, cell: (r) => maskEmail(r.user?.email) || "–" },
            { label: O.cols.kind, cell: (r) => r.kind },
            { label: O.cols.amount, align: "right", cell: (r) => formatMoney(r.totalMinor, r.currency) },
            { label: O.refundedAt, cell: (r) => when(r.refundedAt) },
          ]}
        />
      </Panel>
    </div>
  );
}
