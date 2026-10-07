import "server-only";
import { getPackages, getPricing } from "@/lib/billing/config";
import { spendState } from "@/lib/billing/spend-cap";
import { db } from "@/lib/db";
import { estimateFee, toKobo, usdToKobo } from "./fees";
import type { DateRange } from "./range";

export type ActionCostRow = { action: string; runs: number; coins: number; costUsd: number; costedRuns: number; avgCoins: number; avgCostKobo: number | null; marginPct: number | null };

/** What one coin brings in, on average across naira packages (kobo per coin, before VAT). */
async function revenuePerCoinKobo(): Promise<number> {
  const rules = await getPricing();
  const packages = (await getPackages({ kind: "package" })).filter((p) => p.coins > 0);
  if (packages.length === 0) return 2 * 100;
  const total = packages.reduce((s, p) => s + toKobo(p.priceMinor, p.currency, rules.ngnPerUsd) / p.coins, 0);
  return total / packages.length;
}

export async function costPerAction(range: DateRange): Promise<{ rows: ActionCostRow[]; costPerCoinKobo: number | null; revenuePerCoin: number }> {
  const rules = await getPricing();
  const raw = await db.$queryRaw<{ action: string; runs: number; coins: number; cost: number; costed: number }[]>`
    SELECT action, COUNT(*)::int AS runs, (-SUM(coins))::int AS coins,
           COALESCE(SUM("apiCostUsd"), 0)::float8 AS cost, COUNT("apiCostUsd")::int AS costed
    FROM "CoinLedger"
    WHERE reason = 'spend' AND "createdAt" >= ${range.from} AND "createdAt" <= ${range.to}
    GROUP BY action ORDER BY 4 DESC`;
  const revenuePerCoin = await revenuePerCoinKobo();
  let costKobo = 0;
  let costedCoins = 0;
  const rows = raw.map((r) => {
    const runs = Number(r.runs);
    const coins = Number(r.coins);
    const cost = Number(r.cost);
    const costed = Number(r.costed);
    const avgCoins = runs ? coins / runs : 0;
    const avgCostKobo = costed ? usdToKobo(cost / costed, rules.ngnPerUsd) : null;
    if (costed) {
      costKobo += usdToKobo(cost, rules.ngnPerUsd);
      costedCoins += avgCoins * costed;
    }
    const revenue = avgCoins * revenuePerCoin;
    const marginPct = avgCostKobo !== null && revenue > 0 ? Math.round(((revenue - avgCostKobo) / revenue) * 1000) / 10 : null;
    return { action: r.action, runs, coins, costUsd: cost, costedRuns: costed, avgCoins, avgCostKobo, marginPct };
  });
  return { rows, costPerCoinKobo: costedCoins > 0 ? costKobo / costedCoins : null, revenuePerCoin };
}

export type PackageMargin = { id: string; currency: string; priceMinor: number; coins: number; netKobo: number; feeKobo: number; costKobo: number | null; marginPct: number | null };

/** Margin per package if every coin is spent at the measured cost per coin. */
export async function marginByPackage(costPerCoinKobo: number | null): Promise<PackageMargin[]> {
  const rules = await getPricing();
  const packages = await getPackages();
  return packages.map((p) => {
    const netKobo = toKobo(p.priceMinor, p.currency, rules.ngnPerUsd);
    const processor = p.currency === "USD" ? "flutterwave" : "paystack";
    const gross = Math.round(p.priceMinor * (p.currency === "USD" && !rules.vatOnUsd ? 1 : 1 + rules.vatRate));
    const feeKobo = toKobo(estimateFee({ processor, currency: p.currency, totalMinor: gross }, rules), p.currency, rules.ngnPerUsd);
    const costKobo = costPerCoinKobo === null ? null : Math.round(costPerCoinKobo * p.coins);
    const marginPct = costKobo === null || netKobo <= 0 ? null : Math.round(((netKobo - feeKobo - costKobo) / netKobo) * 1000) / 10;
    return { id: p.id, currency: p.currency, priceMinor: p.priceMinor, coins: p.coins, netKobo, feeKobo, costKobo, marginPct };
  });
}

export async function whales(range: DateRange) {
  const rules = await getPricing();
  const top = await db.usageEvent.groupBy({
    by: ["userId"],
    where: { createdAt: { gte: range.from, lte: range.to }, userId: { not: null } },
    _sum: { costUsd: true },
    orderBy: { _sum: { costUsd: "desc" } },
    take: 10,
  });
  const ids = top.flatMap((t) => (t.userId ? [t.userId] : []));
  const [users, orders] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true, plan: true } }),
    db.order.findMany({ where: { userId: { in: ids }, status: "paid" }, select: { userId: true, totalMinor: true, vatMinor: true, currency: true } }),
  ]);
  return top.map((t) => {
    const costKobo = usdToKobo(Number(t._sum.costUsd ?? 0), rules.ngnPerUsd);
    const revenueKobo = orders.filter((o) => o.userId === t.userId).reduce((s, o) => s + toKobo(o.totalMinor - o.vatMinor, o.currency, rules.ngnPerUsd), 0);
    const user = users.find((u) => u.id === t.userId);
    return { userId: t.userId ?? "", email: user?.email ?? null, plan: user?.plan ?? "free", costKobo, revenueKobo, ratio: revenueKobo > 0 ? Math.round((costKobo / revenueKobo) * 100) : null };
  });
}

export async function breakage(range: DateRange) {
  const [ledger, outstanding] = await Promise.all([
    db.coinLedger.groupBy({ by: ["reason"], where: { createdAt: { gte: range.from, lte: range.to } }, _sum: { coins: true } }),
    db.coinWallet.aggregate({ _sum: { balance: true, monthBalance: true } }),
  ]);
  const sum = (r: string) => ledger.find((l) => l.reason === r)?._sum.coins ?? 0;
  const sold = sum("purchase") + sum("topup");
  const spent = -sum("spend") - sum("refund");
  const expired = -sum("expiry");
  return {
    sold,
    spent,
    expired,
    outstanding: Math.max(0, outstanding._sum.balance ?? 0) + Math.max(0, outstanding._sum.monthBalance ?? 0),
    spendRate: sold > 0 ? Math.round((spent / sold) * 1000) / 10 : null,
  };
}

export async function modelMix(range: DateRange) {
  const rows = await db.usageEvent.groupBy({
    by: ["model"],
    where: { createdAt: { gte: range.from, lte: range.to } },
    _sum: { costUsd: true, inputTokens: true, outputTokens: true },
    _count: { _all: true },
  });
  return rows
    .map((r) => ({ model: r.model, calls: r._count._all, costUsd: Number(r._sum.costUsd ?? 0), inputTokens: r._sum.inputTokens ?? 0, outputTokens: r._sum.outputTokens ?? 0 }))
    .sort((a, b) => b.costUsd - a.costUsd);
}

export async function marginReport(range: DateRange) {
  const actions = await costPerAction(range);
  const [packages, top, coins, models, caps] = await Promise.all([marginByPackage(actions.costPerCoinKobo), whales(range), breakage(range), modelMix(range), spendState(true)]);
  return { actions, packages, whales: top, coins, models, caps };
}
