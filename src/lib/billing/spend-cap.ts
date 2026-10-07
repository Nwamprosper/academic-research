import "server-only";
import { setCheaperModels } from "@/lib/ai/models";
import { db } from "@/lib/db";
import { getPricing } from "./config";

export type CapWindow = { spentUsd: number; capUsd: number | null; pct: number | null };
export type SpendState = { daily: CapWindow; monthly: CapWindow; tripped: boolean; action: string };

const CACHE_MS = 60_000;
let cache: { state: SpendState; at: number } | null = null;

const WAT_OFFSET_MS = 60 * 60 * 1000;

/** Start of today and of this month in Lagos (WAT, UTC+1). */
export function watWindowStarts(now = new Date()): { day: Date; month: Date } {
  const key = new Date(now.getTime() + WAT_OFFSET_MS).toISOString().slice(0, 10);
  return { day: new Date(`${key}T00:00:00+01:00`), month: new Date(`${key.slice(0, 8)}01T00:00:00+01:00`) };
}

function windowOf(spentUsd: number, capUsd: number | null): CapWindow {
  return { spentUsd, capUsd, pct: capUsd && capUsd > 0 ? Math.round((spentUsd / capUsd) * 1000) / 10 : null };
}

/**
 * Model spend today and this month against the caps in Prices and rules (cached for a minute). When a cap
 * is reached, the configured action applies until the window ends: free accounts paused, all writing
 * paused, or long-form tasks moved to a lower-cost model.
 */
export async function spendState(force = false): Promise<SpendState> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.state;
  let state: SpendState = { daily: windowOf(0, null), monthly: windowOf(0, null), tripped: false, action: "pause_free" };
  const rules = await getPricing().catch(() => null);
  if (rules) state = { daily: windowOf(0, rules.apiDailyCapUsd ?? null), monthly: windowOf(0, rules.apiMonthlyCapUsd ?? null), tripped: false, action: rules.apiCapAction ?? "pause_free" };
  if (rules && (rules.apiDailyCapUsd != null || rules.apiMonthlyCapUsd != null)) {
    try {
      const { day, month } = watWindowStarts();
      const [today, thisMonth] = await Promise.all([
        db.usageEvent.aggregate({ where: { createdAt: { gte: day } }, _sum: { costUsd: true } }),
        db.usageEvent.aggregate({ where: { createdAt: { gte: month } }, _sum: { costUsd: true } }),
      ]);
      const daily = windowOf(Number(today._sum.costUsd ?? 0), rules.apiDailyCapUsd);
      const monthly = windowOf(Number(thisMonth._sum.costUsd ?? 0), rules.apiMonthlyCapUsd);
      const tripped = (daily.pct ?? 0) >= 100 || (monthly.pct ?? 0) >= 100;
      state = { daily, monthly, tripped, action: rules.apiCapAction };
    } catch (error) {
      console.error(JSON.stringify({ event: "billing.spend_state_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  setCheaperModels(state.tripped && state.action === "cheaper_model");
  cache = { state, at: Date.now() };
  return state;
}

/** Whether new writing is blocked for this account by a reached spend cap. */
export function capBlocks(state: SpendState, paid: boolean): boolean {
  if (!state.tripped) return false;
  if (state.action === "pause_all") return true;
  if (state.action === "pause_free") return !paid;
  return false;
}

export function clearSpendCache() {
  cache = null;
}
