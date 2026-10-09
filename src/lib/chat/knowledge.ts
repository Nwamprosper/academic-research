import "server-only";
import { createHash } from "node:crypto";
import { getActionCosts, getPackages, getPricing } from "@/lib/billing/config";
import { formatMoney } from "@/lib/billing/format";
import { COINS_COPY } from "@/lib/copy/coins";
import { db } from "@/lib/db";
import { loadHelpFacts } from "@/lib/help/facts";

/**
 * The live price and policy table given to the assistant. Each distinct table is stored once as a
 * `KnowledgeSnapshot`, and every reply keeps the snapshot id, so any answer can be checked later.
 */

export type Knowledge = { id: string; text: string };

const CACHE_MS = 60_000;
let cache: { value: Knowledge; at: number } | null = null;

async function buildData() {
  const [packages, pricing, costs, facts] = await Promise.all([getPackages(), getPricing(), getActionCosts(), loadHelpFacts()]);
  const labels = COINS_COPY.actionLabels as Record<string, string>;
  return {
    packages: packages.map((p) => ({ id: p.id, kind: p.kind, price: formatMoney(p.priceMinor, p.currency), coins: p.coins })),
    actionCosts: Object.entries(costs).map(([action, coins]) => ({ action: labels[action] ?? action, coins })),
    rules: {
      freeCoins: facts.freeCoins,
      bundleDiscountPct: pricing.bundleDiscountPct,
      vatPct: facts.vatPct,
      groupSeatPct: pricing.groupSeatPct,
      groupMembers: `${pricing.groupMinMembers} to ${pricing.groupMaxMembers}`,
      groupWindowHours: pricing.groupWindowHours,
      referralPct: pricing.referralPct,
      refundWindowDays: pricing.refundWindowDays,
      coinExpiryMonthsWithoutUse: pricing.inactivityMonths,
      devicesAllowed: pricing.maxDevices,
      seatIdAttemptsBeforeLock: pricing.seatMaxAttempts,
      seatIdLockMinutes: pricing.seatLockMinutes,
      exportLinkDays: facts.exportDays,
      supportFirstReplyHours: { payments: pricing.supportSlaPaymentHours, other: pricing.supportSlaOtherHours },
      personAnswersChat: facts.chatHours,
    },
  };
}

function render(data: Awaited<ReturnType<typeof buildData>>): string {
  const lines = [
    "Packages and plans (prices before VAT):",
    ...data.packages.map((p) => `- ${p.id} (${p.kind}): ${p.price}, ${p.coins.toLocaleString("en-GB")} coins`),
    "",
    "Coins per action:",
    ...data.actionCosts.map((a) => `- ${a.action}: ${a.coins.toLocaleString("en-GB")} coins`),
    "",
    "Rules:",
    ...Object.entries(data.rules).map(([k, v]) => `- ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`),
  ];
  return lines.join("\n");
}

export async function currentKnowledge(): Promise<Knowledge> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const data = await buildData();
  const json = JSON.stringify(data);
  const hash = createHash("sha256").update(json).digest("hex");
  const row = await db.knowledgeSnapshot.upsert({ where: { hash }, create: { hash, data }, update: {}, select: { id: true } });
  const value = { id: row.id, text: render(data) };
  cache = { value, at: Date.now() };
  return value;
}
