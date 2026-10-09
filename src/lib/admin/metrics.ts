import "server-only";
import { getPricing } from "@/lib/billing/config";
import { db } from "@/lib/db";
import { estimateFee, marginPct, toKobo, usdToKobo } from "./fees";
import { watDayKey, watDays, type DateRange } from "./range";

type OrderItem = { packageId?: string; priceMinor?: number; coins?: number };

export type Totals = {
  revenueKobo: number;
  revenueNgnKobo: number;
  revenueUsdCents: number;
  vatKobo: number;
  feesKobo: number;
  apiKobo: number;
  apiUsd: number;
  hostingKobo: number;
  marginPct: number | null;
  paidOrders: number;
  failedPayments: number;
  refundsKobo: number;
  refunds: number;
  newUsers: number;
  payingUsers: number;
  coinsSold: number;
  coinsSpent: number;
};

export async function totalsFor(from: Date, to: Date): Promise<Totals> {
  const rules = await getPricing();
  const [orders, refunded, failedPayments, newUsers, usage, ledger] = await Promise.all([
    db.order.findMany({
      where: { status: { in: ["paid", "refunded"] }, paidAt: { gte: from, lte: to } },
      select: { userId: true, processor: true, currency: true, totalMinor: true, vatMinor: true, status: true },
      take: 50_000,
    }),
    db.order.findMany({ where: { status: "refunded", refundedAt: { gte: from, lte: to } }, select: { totalMinor: true, currency: true } }),
    db.payment.count({ where: { status: { in: ["failed", "abandoned"] }, createdAt: { gte: from, lte: to } } }),
    db.user.count({ where: { createdAt: { gte: from, lte: to } } }),
    db.usageEvent.aggregate({ where: { createdAt: { gte: from, lte: to } }, _sum: { costUsd: true } }),
    db.coinLedger.groupBy({ by: ["reason"], where: { createdAt: { gte: from, lte: to } }, _sum: { coins: true } }),
  ]);

  let revenueKobo = 0;
  let revenueNgnKobo = 0;
  let revenueUsdCents = 0;
  let vatKobo = 0;
  let feesKobo = 0;
  const payers = new Set<string>();
  for (const o of orders) {
    const net = o.totalMinor - o.vatMinor;
    revenueKobo += toKobo(net, o.currency, rules.ngnPerUsd);
    vatKobo += toKobo(o.vatMinor, o.currency, rules.ngnPerUsd);
    feesKobo += toKobo(estimateFee(o, rules), o.currency, rules.ngnPerUsd);
    if (o.currency === "USD") revenueUsdCents += net;
    else revenueNgnKobo += net;
    if (o.userId) payers.add(o.userId);
  }
  const apiUsd = Number(usage._sum.costUsd ?? 0);
  const apiKobo = usdToKobo(apiUsd, rules.ngnPerUsd);
  const days = Math.max(1, (to.getTime() - from.getTime()) / 86_400_000);
  const hostingKobo = Math.round(((rules.hostingMonthlyNgn * 100) / 30) * days);
  const sum = (reason: string) => ledger.find((l) => l.reason === reason)?._sum.coins ?? 0;

  return {
    revenueKobo,
    revenueNgnKobo,
    revenueUsdCents,
    vatKobo,
    feesKobo,
    apiKobo,
    apiUsd,
    hostingKobo,
    marginPct: marginPct(revenueKobo, apiKobo + feesKobo + hostingKobo),
    paidOrders: orders.filter((o) => o.status === "paid").length,
    failedPayments,
    refundsKobo: refunded.reduce((s, o) => s + toKobo(o.totalMinor, o.currency, rules.ngnPerUsd), 0),
    refunds: refunded.length,
    newUsers,
    payingUsers: payers.size,
    coinsSold: sum("purchase") + sum("topup"),
    coinsSpent: -sum("spend") - sum("refund"),
  };
}

export type DailySeries = { days: string[]; revenueKobo: number[]; apiKobo: number[]; coinsSold: number[]; coinsSpent: number[] };

async function dailySeries(from: Date, to: Date): Promise<DailySeries> {
  const rules = await getPricing();
  const days = watDays(from, to);
  const index = new Map(days.map((d, i) => [d, i]));
  const zero = () => days.map(() => 0);
  const out: DailySeries = { days, revenueKobo: zero(), apiKobo: zero(), coinsSold: zero(), coinsSpent: zero() };

  const [orders, usage, ledger] = await Promise.all([
    db.order.findMany({
      where: { status: { in: ["paid", "refunded"] }, paidAt: { gte: from, lte: to } },
      select: { paidAt: true, totalMinor: true, vatMinor: true, currency: true },
      take: 50_000,
    }),
    db.$queryRaw<{ day: string; usd: number }[]>`
      SELECT to_char("createdAt" + interval '1 hour', 'YYYY-MM-DD') AS day, COALESCE(SUM("costUsd"), 0)::float8 AS usd
      FROM "UsageEvent" WHERE "createdAt" >= ${from} AND "createdAt" <= ${to} GROUP BY 1`,
    db.$queryRaw<{ day: string; reason: string; coins: number }[]>`
      SELECT to_char("createdAt" + interval '1 hour', 'YYYY-MM-DD') AS day, reason, SUM(coins)::int AS coins
      FROM "CoinLedger" WHERE "createdAt" >= ${from} AND "createdAt" <= ${to} GROUP BY 1, 2`,
  ]);

  for (const o of orders) {
    const i = o.paidAt ? index.get(watDayKey(o.paidAt)) : undefined;
    if (i !== undefined) out.revenueKobo[i] += toKobo(o.totalMinor - o.vatMinor, o.currency, rules.ngnPerUsd);
  }
  for (const u of usage) {
    const i = index.get(u.day);
    if (i !== undefined) out.apiKobo[i] += usdToKobo(Number(u.usd), rules.ngnPerUsd);
  }
  for (const l of ledger) {
    const i = index.get(l.day);
    if (i === undefined) continue;
    if (l.reason === "purchase" || l.reason === "topup") out.coinsSold[i] += Number(l.coins);
    if (l.reason === "spend" || l.reason === "refund") out.coinsSpent[i] -= Number(l.coins);
  }
  return out;
}

export type PackageMix = { packageId: string; orders: number; revenueKobo: number; coins: number }[];

export async function packageMix(from: Date, to: Date): Promise<PackageMix> {
  const rules = await getPricing();
  const orders = await db.order.findMany({
    where: { status: "paid", paidAt: { gte: from, lte: to } },
    select: { items: true, currency: true, discountMinor: true, subtotalMinor: true },
    take: 50_000,
  });
  const mix = new Map<string, { orders: number; revenueKobo: number; coins: number }>();
  for (const o of orders) {
    const items = Array.isArray(o.items) ? (o.items as OrderItem[]) : [];
    const share = o.subtotalMinor > 0 ? (o.subtotalMinor - o.discountMinor) / o.subtotalMinor : 1;
    for (const item of items) {
      const id = item.packageId ?? "other";
      const row = mix.get(id) ?? { orders: 0, revenueKobo: 0, coins: 0 };
      row.orders += 1;
      row.revenueKobo += toKobo(Math.round((item.priceMinor ?? 0) * share), o.currency, rules.ngnPerUsd);
      row.coins += item.coins ?? 0;
      mix.set(id, row);
    }
  }
  return [...mix.entries()].map(([packageId, v]) => ({ packageId, ...v })).sort((a, b) => b.revenueKobo - a.revenueKobo);
}

export type AttentionItem = { id: string; label: string; count: number; href: string; tone: "bad" | "warn" };

export async function attentionItems(): Promise<AttentionItem[]> {
  const rules = await getPricing();
  const now = Date.now();
  const [alerts, critical, groups, newTickets, overdue, stuckPayments, scheduled, accuracy] = await Promise.all([
    db.adminAlert.count({ where: { status: "open" } }),
    db.adminAlert.count({ where: { status: "open", severity: "critical" } }),
    db.group.count({ where: { flagged: true, reviewedAt: null, status: { not: "expired" } } }),
    db.supportTicket.count({ where: { status: "new" } }),
    db.supportTicket.count({
      where: {
        firstResponseAt: null,
        status: { in: ["new", "in_progress"] },
        OR: [
          { category: "payments", createdAt: { lt: new Date(now - rules.supportSlaPaymentHours * 3_600_000) } },
          { category: { not: "payments" }, createdAt: { lt: new Date(now - rules.supportSlaOtherHours * 3_600_000) } },
        ],
      },
    }),
    db.payment.count({ where: { status: "pending", createdAt: { lt: new Date(now - 30 * 60_000), gt: new Date(now - 2 * 86_400_000) } } }),
    db.configChange.count({ where: { status: "scheduled" } }),
    db.supportTicket.count({ where: { category: "accuracy", status: { not: "resolved" } } }),
  ]);
  const items: AttentionItem[] = [
    { id: "critical", label: "Critical alerts", count: critical, href: "/admin/alerts", tone: "bad" },
    { id: "alerts", label: "Open alerts", count: alerts - critical, href: "/admin/alerts", tone: "warn" },
    { id: "groups", label: "Groups waiting for review", count: groups, href: "/admin/groups?tab=review", tone: "warn" },
    { id: "overdue", label: "Tickets past their response target", count: overdue, href: "/admin/support?status=overdue", tone: "bad" },
    { id: "accuracy", label: "Open accuracy problem reports", count: accuracy, href: "/admin/support?category=accuracy", tone: "bad" },
    { id: "tickets", label: "New support tickets", count: newTickets, href: "/admin/support", tone: "warn" },
    { id: "payments", label: "Payments pending for over 30 minutes", count: stuckPayments, href: "/admin/orders?tab=reconcile", tone: "warn" },
    { id: "scheduled", label: "Scheduled price changes", count: scheduled, href: "/admin/config", tone: "warn" },
  ];
  return items.filter((i) => i.count > 0);
}

export async function overview(range: DateRange) {
  const [current, previous, series, mix, attention] = await Promise.all([
    totalsFor(range.from, range.to),
    totalsFor(range.previousFrom, range.from),
    dailySeries(range.from, range.to),
    packageMix(range.from, range.to),
    attentionItems(),
  ]);
  return { current, previous, series, mix, attention };
}

/** "+12%" against the previous period, or null when there is nothing to compare with. */
export function change(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}
