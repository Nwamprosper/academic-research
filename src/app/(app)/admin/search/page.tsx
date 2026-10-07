import Link from "next/link";
import { PageHeader, Panel, StatusPill } from "@/components/admin/kit";
import { requireAdmin } from "@/lib/admin/access";
import { maskEmail } from "@/lib/admin/mask";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";

const A = ADMIN_COPY;

export default async function AdminSearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const q = ((await searchParams).q ?? "").trim().slice(0, 120);
  if (!q) return <PageHeader title={A.searchTitle} body={A.searchPlaceholder} />;

  const contains = { contains: q, mode: "insensitive" as const };
  const [users, orders, payments, tickets, seats, groups, exports] = await Promise.all([
    db.user.findMany({
      where: { OR: [{ id: q }, { email: contains }, { name: contains }, { phone: { contains: q } }, { publicCode: q }, { referralCode: q }] },
      select: { id: true, email: true, name: true, plan: true, suspendedAt: true },
      take: 10,
    }),
    db.order.findMany({ where: { id: q }, select: { id: true, kind: true, status: true, totalMinor: true, currency: true, createdAt: true }, take: 5 }),
    db.payment.findMany({ where: { OR: [{ reference: q }, { processorTxId: q }] }, select: { id: true, orderId: true, reference: true, status: true, amountMinor: true, currency: true }, take: 5 }),
    db.supportTicket.findMany({
      where: { OR: [{ id: q }, { subject: contains }, { contactEmail: contains }, { orderReference: q }] },
      select: { id: true, subject: true, status: true, createdAt: true },
      take: 10,
    }),
    db.groupSeat.findMany({ where: { seatId: q.toUpperCase() }, select: { id: true, seatId: true, status: true, groupId: true }, take: 5 }),
    db.group.findMany({ where: { code: q.toUpperCase() }, select: { id: true, code: true, status: true }, take: 5 }),
    db.export.findMany({ where: { watermarkId: q }, select: { id: true, watermarkId: true }, take: 5 }),
  ]);

  const total = users.length + orders.length + payments.length + tickets.length + seats.length + groups.length + exports.length;

  return (
    <div className="space-y-4">
      <PageHeader title={A.searchTitle} body={`“${q}”`} />
      {total === 0 && <p className="text-sm text-muted">{A.searchEmpty}</p>}
      {users.length > 0 && (
        <Panel title={A.nav.users}>
          <ul className="divide-y divide-line text-sm">
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/admin/users?open=${u.id}`} className="min-w-0 truncate font-medium text-ink hover:underline">
                  {maskEmail(u.email) || u.id}
                </Link>
                <StatusPill status={u.suspendedAt ? "suspended" : u.plan} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {(orders.length > 0 || payments.length > 0) && (
        <Panel title={A.nav.orders}>
          <ul className="divide-y divide-line text-sm">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/admin/orders?open=${o.id}`} className="min-w-0 truncate font-mono text-xs text-ink hover:underline">
                  {o.id} · {o.kind} · {formatMoney(o.totalMinor, o.currency)} · {formatTransactionTime(o.createdAt.toISOString())}
                </Link>
                <StatusPill status={o.status} />
              </li>
            ))}
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={p.orderId ? `/admin/orders?open=${p.orderId}` : `/admin/orders?q=${p.reference}`} className="min-w-0 truncate font-mono text-xs text-ink hover:underline">
                  {p.reference} · {formatMoney(p.amountMinor, p.currency)}
                </Link>
                <StatusPill status={p.status} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {tickets.length > 0 && (
        <Panel title={A.nav.support}>
          <ul className="divide-y divide-line text-sm">
            {tickets.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/admin/support?open=${t.id}`} className="min-w-0 truncate font-medium text-ink hover:underline">
                  {t.subject}
                </Link>
                <StatusPill status={t.status} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {(seats.length > 0 || groups.length > 0) && (
        <Panel title={A.nav.groups}>
          <ul className="divide-y divide-line text-sm">
            {groups.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/admin/groups?open=${g.id}`} className="font-mono text-ink hover:underline">
                  {g.code}
                </Link>
                <StatusPill status={g.status} />
              </li>
            ))}
            {seats.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/admin/groups?open=${s.groupId}`} className="font-mono text-ink hover:underline">
                  {s.seatId}
                </Link>
                <StatusPill status={s.status} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {exports.length > 0 && (
        <Panel title={A.nav.trace}>
          <ul className="text-sm">
            {exports.map((e) => (
              <li key={e.id} className="py-2">
                <Link href={`/admin/trace?q=${encodeURIComponent(e.watermarkId ?? "")}`} className="font-mono text-ink hover:underline">
                  {e.watermarkId}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
