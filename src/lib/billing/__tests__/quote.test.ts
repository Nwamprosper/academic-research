import { describe, expect, it } from "vitest";
import { PACKAGE_DEFAULTS, PRICING_DEFAULTS } from "../defaults";
import { groupSeatPrice, quoteConversion, quoteGroupSeat, quoteOrder, referralCommission } from "../quote";

const catalogue = PACKAGE_DEFAULTS;
const pricing = PRICING_DEFAULTS;
const pkg = (id: string) => catalogue.find((p) => p.id === id)!;

describe("quoteOrder", () => {
  it("prices one package with 7.5% VAT on top", () => {
    const result = quoteOrder(["siwes"], catalogue, pricing);
    expect(result).toEqual({
      ok: true,
      quote: { kind: "package", items: [{ packageId: "siwes", priceMinor: 500_000, coins: 3_500 }], currency: "NGN", subtotalMinor: 500_000, discountType: null, discountMinor: 0, vatMinor: 37_500, creditMinor: 0, totalMinor: 537_500, coins: 3_500 },
    });
  });

  it("gives two or more packages the bundle discount, with VAT on the discounted price", () => {
    const result = quoteOrder(["siwes", "project"], catalogue, pricing);
    if (!result.ok) throw new Error(result.error);
    expect(result.quote).toMatchObject({ kind: "bundle", subtotalMinor: 1_500_000, discountType: "bundle", discountMinor: 225_000, vatMinor: 95_625, totalMinor: 1_370_625, coins: 11_000 });
  });

  it("adds no VAT to dollar plans by default, and VAT when the flag is on", () => {
    const plain = quoteOrder(["intl_student"], catalogue, pricing);
    expect(plain.ok && plain.quote).toMatchObject({ kind: "subscription", currency: "USD", vatMinor: 0, totalMinor: 1_000 });
    const taxed = quoteOrder(["intl_student"], catalogue, { ...pricing, vatOnUsd: true });
    expect(taxed.ok && taxed.quote).toMatchObject({ vatMinor: 75, totalMinor: 1_075 });
  });

  it("applies wallet credit after VAT, on naira orders only, never below zero", () => {
    const part = quoteOrder(["topup_ngn_1000"], catalogue, pricing, 50_000);
    expect(part.ok && part.quote).toMatchObject({ kind: "topup", vatMinor: 7_500, creditMinor: 50_000, totalMinor: 57_500 });
    const all = quoteOrder(["topup_ngn_1000"], catalogue, pricing, 1_000_000);
    expect(all.ok && all.quote).toMatchObject({ creditMinor: 107_500, totalMinor: 0 });
    const usd = quoteOrder(["topup_usd_2"], catalogue, pricing, 50_000);
    expect(usd.ok && usd.quote).toMatchObject({ creditMinor: 0, totalMinor: 200 });
    const plan = quoteOrder(["intl_pro"], catalogue, pricing, 50_000);
    expect(plan.ok && plan.quote.creditMinor).toBe(0);
    expect(plan.ok && plan.quote).toMatchObject({ currency: "NGN", vatMinor: 0, totalMinor: 1_000_000 });
  });

  it("refuses empty, unknown, inactive, duplicate and mixed orders", () => {
    expect(quoteOrder([], catalogue, pricing)).toEqual({ ok: false, error: "EMPTY" });
    expect(quoteOrder(["nope"], catalogue, pricing)).toEqual({ ok: false, error: "UNKNOWN" });
    expect(quoteOrder(["siwes"], catalogue.map((p) => ({ ...p, active: p.id !== "siwes" })), pricing)).toEqual({ ok: false, error: "UNKNOWN" });
    expect(quoteOrder(["siwes", "siwes"], catalogue, pricing)).toEqual({ ok: false, error: "DUPLICATE" });
    expect(quoteOrder(["siwes", "topup_ngn_1000"], catalogue, pricing)).toEqual({ ok: false, error: "MIXED" });
    expect(quoteOrder(["topup_ngn_1000", "topup_ngn_2000"], catalogue, pricing)).toEqual({ ok: false, error: "ONE_ONLY" });
    expect(quoteOrder(["intl_student", "intl_pro"], catalogue, pricing)).toEqual({ ok: false, error: "MIXED" });
  });
});

describe("group seats and conversion", () => {
  it("prices a seat at 80% plus VAT, without credit", () => {
    expect(groupSeatPrice(1_000_000, pricing)).toBe(800_000);
    expect(quoteGroupSeat(pkg("project"), pricing)).toMatchObject({ kind: "group_seat", discountType: "group", discountMinor: 200_000, vatMinor: 60_000, totalMinor: 860_000, creditMinor: 0, coins: 7_500 });
  });

  it("converts an under-filled seat for the difference", () => {
    expect(quoteConversion(pkg("project"), pricing)).toMatchObject({ kind: "group_convert", subtotalMinor: 200_000, vatMinor: 15_000, totalMinor: 215_000, coins: 7_500 });
  });

  it("pays 15% referral commission on the price before VAT", () => {
    const bundle = quoteOrder(["siwes", "project"], catalogue, pricing);
    if (!bundle.ok) throw new Error(bundle.error);
    expect(referralCommission(bundle.quote, pricing)).toBe(191_250);
  });
});
