/**
 * Order pricing (pure; no database). Every checkout total is computed here on the server from config:
 * the client only says which packages it wants, never a price or a discount.
 */
import type { Currency, PackageDefaults, PricingRules } from "./defaults";

export type QuotePackage = Pick<PackageDefaults, "id" | "kind" | "currency" | "priceMinor" | "coins"> & { active?: boolean };

export type OrderKind = "package" | "bundle" | "topup" | "group_seat" | "group_convert" | "subscription";

export type OrderItem = { packageId: string; priceMinor: number; coins: number };

export type Quote = {
  kind: OrderKind;
  items: OrderItem[];
  currency: Currency;
  subtotalMinor: number;
  discountType: "bundle" | "group" | null;
  discountMinor: number;
  vatMinor: number;
  /** Referral wallet credit applied (kobo, naira orders only). */
  creditMinor: number;
  totalMinor: number;
  coins: number;
};

export type QuoteError = "EMPTY" | "UNKNOWN" | "MIXED" | "DUPLICATE" | "ONE_ONLY";

export type QuoteResult = { ok: true; quote: Quote } | { ok: false; error: QuoteError };

function vatOf(taxable: number, currency: Currency, pricing: PricingRules, kind?: OrderKind): number {
  if (kind === "subscription" && currency === "NGN") return 0; // the fixed naira monthly price is the amount charged
  if (currency === "USD" && !pricing.vatOnUsd) return 0;
  return Math.round(Math.max(0, taxable) * pricing.vatRate);
}

/** Applies VAT and then wallet credit (credit pays part of the total; it never reduces VAT). */
function finish(base: Omit<Quote, "vatMinor" | "creditMinor" | "totalMinor">, pricing: PricingRules, creditAvailable: number): Quote {
  const taxable = base.subtotalMinor - base.discountMinor;
  const vatMinor = vatOf(taxable, base.currency, pricing, base.kind);
  const gross = taxable + vatMinor;
  const creditMinor = base.currency === "NGN" ? Math.min(Math.max(0, Math.floor(creditAvailable)), gross) : 0;
  return { ...base, vatMinor, creditMinor, totalMinor: gross - creditMinor };
}

/**
 * Packages (one, or two or more as a bundle with the bundle discount), one top-up, or one monthly plan.
 * `creditAvailable` is the wallet credit the user chose to use (0 when not used).
 */
export function quoteOrder(ids: string[], catalogue: QuotePackage[], pricing: PricingRules, creditAvailable = 0): QuoteResult {
  if (!ids.length) return { ok: false, error: "EMPTY" };
  if (new Set(ids).size !== ids.length) return { ok: false, error: "DUPLICATE" };
  const byId = new Map(catalogue.map((p) => [p.id, p]));
  const chosen = ids.map((id) => byId.get(id));
  if (chosen.some((p) => !p || p.active === false)) return { ok: false, error: "UNKNOWN" };
  const list = chosen as QuotePackage[];
  const kinds = new Set(list.map((p) => p.kind));
  const currencies = new Set(list.map((p) => p.currency));
  if (kinds.size > 1 || currencies.size > 1) return { ok: false, error: "MIXED" };
  const kind = list[0].kind;
  if (kind !== "package" && list.length > 1) return { ok: false, error: "ONE_ONLY" };

  const items = list.map((p) => ({ packageId: p.id, priceMinor: p.priceMinor, coins: p.coins }));
  const subtotalMinor = items.reduce((sum, i) => sum + i.priceMinor, 0);
  const bundle = kind === "package" && list.length >= 2;
  const discountMinor = bundle ? Math.round((subtotalMinor * pricing.bundleDiscountPct) / 100) : 0;
  const orderKind: OrderKind = kind === "package" ? (bundle ? "bundle" : "package") : kind === "topup" ? "topup" : "subscription";
  return {
    ok: true,
    quote: finish(
      {
        kind: orderKind,
        items,
        currency: list[0].currency,
        subtotalMinor,
        discountType: bundle ? "bundle" : null,
        discountMinor,
        coins: items.reduce((sum, i) => sum + i.coins, 0),
      },
      pricing,
      orderKind === "subscription" ? 0 : creditAvailable,
    ),
  };
}

/** A group seat: the package at the group share of its price (no bundle discount, no wallet credit). */
export function quoteGroupSeat(pkg: QuotePackage, pricing: PricingRules): Quote {
  const seatPrice = groupSeatPrice(pkg.priceMinor, pricing);
  return finish(
    {
      kind: "group_seat",
      items: [{ packageId: pkg.id, priceMinor: pkg.priceMinor, coins: pkg.coins }],
      currency: pkg.currency,
      subtotalMinor: pkg.priceMinor,
      discountType: "group",
      discountMinor: pkg.priceMinor - seatPrice,
      coins: pkg.coins,
    },
    pricing,
    0,
  );
}

export function groupSeatPrice(priceMinor: number, pricing: PricingRules): number {
  return Math.round((priceMinor * pricing.groupSeatPct) / 100);
}

/** An under-filled group seat converted to an individual package: the seat price already paid is deducted. */
export function quoteConversion(pkg: QuotePackage, pricing: PricingRules, creditAvailable = 0): Quote {
  const seatPrice = groupSeatPrice(pkg.priceMinor, pricing);
  return finish(
    {
      kind: "group_convert",
      items: [{ packageId: pkg.id, priceMinor: pkg.priceMinor - seatPrice, coins: pkg.coins }],
      currency: pkg.currency,
      subtotalMinor: pkg.priceMinor - seatPrice,
      discountType: null,
      discountMinor: 0,
      coins: pkg.coins,
    },
    pricing,
    creditAvailable,
  );
}

/** Referral commission on an individual purchase: a share of what was paid before VAT. */
export function referralCommission(quote: Pick<Quote, "subtotalMinor" | "discountMinor">, pricing: PricingRules): number {
  return Math.round(((quote.subtotalMinor - quote.discountMinor) * pricing.referralPct) / 100);
}
