import type { PricingRules } from "@/lib/billing/defaults";

type FeeRules = Pick<PricingRules, "feePaystackPct" | "feePaystackFlatKobo" | "feePaystackCapKobo" | "feeFlutterwaveLocalPct" | "feeFlutterwaveIntlPct">;

/** Paystack local cards: a percentage plus a flat fee from NGN 2,500, capped. */
const PAYSTACK_FLAT_FROM_KOBO = 250_000;

/** Estimated processor fee, in the order's minor units, for margin figures (not what the processor bills). */
export function estimateFee(order: { processor: string; currency: string; totalMinor: number }, rules: FeeRules): number {
  if (order.totalMinor <= 0 || order.processor === "credit") return 0;
  if (order.processor === "paystack") {
    const fee = (order.totalMinor * rules.feePaystackPct) / 100 + (order.totalMinor >= PAYSTACK_FLAT_FROM_KOBO ? rules.feePaystackFlatKobo : 0);
    return Math.round(Math.min(fee, rules.feePaystackCapKobo));
  }
  const pct = order.currency === "USD" ? rules.feeFlutterwaveIntlPct : rules.feeFlutterwaveLocalPct;
  return Math.round((order.totalMinor * pct) / 100);
}

/** Minor units of either currency in kobo. */
export function toKobo(minor: number, currency: string, ngnPerUsd: number): number {
  return currency === "USD" ? Math.round(minor * ngnPerUsd) : minor;
}

export function usdToKobo(usd: number, ngnPerUsd: number): number {
  return Math.round(usd * ngnPerUsd * 100);
}

export function marginPct(revenueKobo: number, costKobo: number): number | null {
  if (revenueKobo <= 0) return null;
  return Math.round(((revenueKobo - costKobo) / revenueKobo) * 1000) / 10;
}
