import "server-only";
import { getPackages, getPlanConfig, getPricing } from "@/lib/billing/config";
import { formatMoney } from "@/lib/billing/format";
import { LAPSE_RETENTION_DAYS } from "@/lib/billing/payment-state";
import { EXPORT_TTL_MS } from "@/lib/export/service";
import { getFeedbackConfig } from "@/lib/feedback/config";
import { NOTICE_DAYS } from "@/lib/legal/schedule";
import { hoursLabel } from "@/lib/support/hours";

const DAY_MS = 24 * 60 * 60 * 1000;

export type HelpFacts = Record<string, string>;

const count = (n: number) => n.toLocaleString("en-GB");

/**
 * Prices and rules from the live config, as display strings keyed for `{placeholder}` use in help articles,
 * the FAQ, the legal drafts and the assistant's knowledge base, so none of them can go stale.
 */
export async function loadHelpFacts(): Promise<HelpFacts> {
  const [packages, pricing, free, feedback] = await Promise.all([getPackages({ all: true }), getPricing(), getPlanConfig("free"), getFeedbackConfig()]);
  const facts: HelpFacts = {
    bundlePct: String(pricing.bundleDiscountPct),
    vatPct: String(Math.round(pricing.vatRate * 1000) / 10),
    freeCoins: count(free.freeWallet ?? 0),
    freeSlides: String(free.slideCap ?? 5),
    seatPct: String(pricing.groupSeatPct),
    groupMin: String(pricing.groupMinMembers),
    groupMax: String(pricing.groupMaxMembers),
    groupHours: String(pricing.groupWindowHours),
    referralPct: String(pricing.referralPct),
    refundDays: String(pricing.refundWindowDays),
    expiryMonths: String(pricing.inactivityMonths),
    devices: String(pricing.maxDevices),
    seatAttempts: String(pricing.seatMaxAttempts),
    seatLockMinutes: String(pricing.seatLockMinutes),
    exportDays: String(Math.round(EXPORT_TTL_MS / DAY_MS)),
    chatMonths: String(pricing.chatRetentionMonths),
    lapseDays: String(LAPSE_RETENTION_DAYS),
    noticeDays: String(NOTICE_DAYS),
    chatHours: hoursLabel(feedback.supportHours),
  };
  for (const p of packages) {
    facts[`price.${p.id}`] = formatMoney(p.priceMinor, p.currency);
    facts[`coins.${p.id}`] = count(p.coins);
  }
  facts.topups = packages
    .filter((p) => p.kind === "topup" && p.active)
    .map((p) => `${formatMoney(p.priceMinor, p.currency)} for ${count(p.coins)} coins`)
    .join("; ");
  return facts;
}

/** Replaces `{key}` with the fact's value; unknown keys are left visible so a missing fact is noticed. */
export function fillFacts(text: string, facts: HelpFacts): string {
  return text.replace(/\{([a-zA-Z_.]+)\}/g, (match, key: string) => facts[key] ?? match);
}
