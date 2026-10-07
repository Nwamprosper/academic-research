import "server-only";
import { getPricing } from "@/lib/billing/config";
import { formatMoney } from "@/lib/billing/format";
import { db } from "@/lib/db";
import { searchHelp } from "@/lib/help/service";
import type { ChatIntent } from "./guard";

/**
 * Read-only lookups for the support chat. Every query is scoped to the signed-in user's own id, nothing here
 * writes, and results never include a Seat ID, card details, IP hashes or device keys.
 */

export type ToolName = "get_coin_balance" | "get_recent_orders" | "get_group_status" | "get_device_count" | "get_run_status" | "search_help_articles";

export type ToolCall = { name: ToolName; ok: boolean; result?: unknown };

export type ArticleCard = { slug: string; title: string; answer: string };

export type ToolOutput = { calls: ToolCall[]; articles: ArticleCard[]; failed: boolean };

const INTENT_TOOLS: Record<ChatIntent, ToolName> = {
  coins: "get_coin_balance",
  orders: "get_recent_orders",
  groups: "get_group_status",
  devices: "get_device_count",
  runs: "get_run_status",
};

export async function getCoinBalance(userId: string) {
  const [user, wallet] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { plan: true } }),
    db.coinWallet.findUnique({ where: { userId }, select: { balance: true, monthBalance: true } }),
  ]);
  return { plan: user?.plan ?? "free", coins: Math.max(0, (wallet?.balance ?? 0) + (wallet?.monthBalance ?? 0)) };
}

export async function getRecentOrders(userId: string) {
  const orders = await db.order.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, kind: true, status: true, totalMinor: true, currency: true, coins: true, createdAt: true, paidAt: true, fulfilledAt: true },
  });
  return orders.map((o) => ({
    reference: o.id.slice(-8).toUpperCase(),
    kind: o.kind,
    status: o.status,
    amount: formatMoney(o.totalMinor, o.currency),
    coins: o.coins,
    placedAt: o.createdAt.toISOString(),
    paid: Boolean(o.paidAt),
    coinsAdded: Boolean(o.fulfilledAt),
  }));
}

export async function getGroupStatus(userId: string) {
  const [seats, pricing] = await Promise.all([
    db.groupSeat.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { status: true, group: { select: { code: true, packageId: true, status: true, paidCount: true, flagged: true, expiresAt: true } } },
    }),
    getPricing(),
  ]);
  return seats.map((s) => ({
    groupCode: s.group.code,
    package: s.group.packageId,
    groupStatus: s.group.status,
    yourSeat: s.status,
    paidMembers: s.group.paidCount,
    membersNeeded: Math.max(0, pricing.groupMinMembers - s.group.paidCount),
    underReview: s.group.flagged,
    closesAt: s.group.expiresAt.toISOString(),
  }));
}

export async function getDeviceCount(userId: string) {
  const [count, pricing] = await Promise.all([db.userDevice.count({ where: { userId, revokedAt: null } }), getPricing()]);
  return { signedInDevices: count, allowed: pricing.maxDevices };
}

export async function getRunStatus(userId: string) {
  const [documents, failed] = await Promise.all([
    db.fullDocument.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: { workType: true, status: true, error: true, updatedAt: true },
    }),
    db.generation.findFirst({ where: { userId, status: "failed" }, orderBy: { createdAt: "desc" }, select: { task: true, createdAt: true } }),
  ]);
  return {
    documents: documents.map((d) => ({ workType: d.workType, status: d.status, message: d.error, updatedAt: d.updatedAt.toISOString() })),
    lastFailed: failed ? { task: failed.task, at: failed.createdAt.toISOString() } : null,
  };
}

const RUNNERS: Record<Exclude<ToolName, "search_help_articles">, (userId: string) => Promise<unknown>> = {
  get_coin_balance: getCoinBalance,
  get_recent_orders: getRecentOrders,
  get_group_status: getGroupStatus,
  get_device_count: getDeviceCount,
  get_run_status: getRunStatus,
};

/**
 * Runs the account lookups the message needs (signed-in users only) and the help search (everyone). A failed
 * lookup is reported, never thrown, so the reply can say it could not check and offer a person.
 */
export async function runTools(userId: string | null, intents: ChatIntent[], query: string): Promise<ToolOutput> {
  const names = userId ? [...new Set(intents.map((i) => INTENT_TOOLS[i]))] : [];
  const [lookups, help] = await Promise.all([
    Promise.all(
      names.map(async (name): Promise<ToolCall> => {
        try {
          return { name, ok: true, result: await RUNNERS[name as keyof typeof RUNNERS](userId as string) };
        } catch (error) {
          console.error(JSON.stringify({ event: "chat.tool_failed", tool: name, error: error instanceof Error ? error.name : "UnknownError" }));
          return { name, ok: false };
        }
      }),
    ),
    searchHelp(query, 3)
      .then((r) => ({ ok: true as const, articles: r.articles.slice(0, 3) }))
      .catch(() => ({ ok: false as const, articles: [] as ArticleCard[] })),
  ]);
  const calls: ToolCall[] = [...lookups, { name: "search_help_articles", ok: help.ok, result: help.articles.map((a) => a.slug) }];
  return { calls, articles: help.articles, failed: lookups.some((c) => !c.ok) };
}

/** Lookup results as a data block for the system prompt. */
export function toolDataBlock(output: ToolOutput): string {
  const lines = output.calls
    .filter((c) => c.name !== "search_help_articles")
    .map((c) => (c.ok ? `${c.name}: ${JSON.stringify(c.result)}` : `${c.name}: FAILED (say you could not check this and offer a person)`));
  const articles = output.articles.map((a) => `- ${a.title} (/help/guides/${a.slug}): ${a.answer}`);
  return [
    lines.length ? `<account_lookups>\n${lines.join("\n")}\n</account_lookups>` : "",
    articles.length ? `<help_articles>\n${articles.join("\n")}\n</help_articles>` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
