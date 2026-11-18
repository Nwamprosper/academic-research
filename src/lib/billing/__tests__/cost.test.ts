import { describe, expect, it } from "vitest";
import { actionForOutput, nextStepActions, toNextStepPricing } from "../actions";
import { estimateCostUsd, usdToCoins } from "../cost";
import { ACTION_COST_DEFAULTS, ACTION_IDS, MODEL_PRICES_USD_PER_MTOK, PACKAGE_DEFAULTS, PLAN_DEFAULTS, PRICING_DEFAULTS } from "../defaults";

describe("estimateCostUsd", () => {
  it("prices Opus input and output per million tokens", () => {
    expect(estimateCostUsd("opus", { inputTokens: 1_000_000, outputTokens: 0 })).toBe(4);
    expect(estimateCostUsd("opus", { inputTokens: 0, outputTokens: 1_000_000 })).toBe(20);
    expect(estimateCostUsd("opus", { inputTokens: 20_000, outputTokens: 4_000 })).toBe(0.16);
  });

  it("covers a Haiku basic summary with the summary-basic coin cost", () => {
    const usd = estimateCostUsd("haiku", { inputTokens: 3_000, outputTokens: 600 });
    expect(usd).toBe(0.006);
    expect(ACTION_COST_DEFAULTS["summary-basic"]).toBeGreaterThanOrEqual(Math.ceil(usdToCoins(usd)));
  });

  it("prices Haiku below Sonnet", () => {
    const tokens = { inputTokens: 10_000, outputTokens: 2_000 };
    expect(estimateCostUsd("haiku", tokens)).toBeLessThan(estimateCostUsd("sonnet", tokens));
  });

  it("prices Anthropic cache reads and writes on top of input tokens", () => {
    expect(estimateCostUsd("sonnet", { inputTokens: 0, outputTokens: 0, cacheReadTokens: 10_000, cacheWriteTokens: 10_000 })).toBe(0.027);
  });

  it("covers the Claude tiers and the optional embedding tier", () => {
    expect(Object.keys(MODEL_PRICES_USD_PER_MTOK).sort()).toEqual(["haiku", "openai-embedding", "opus", "sonnet"]);
  });

  it("covers a Sonnet basic summary with the summary-basic coin cost", () => {
    const usd = estimateCostUsd("sonnet", { inputTokens: 3_000, outputTokens: 600 });
    expect(usd).toBe(0.012);
    expect(ACTION_COST_DEFAULTS["summary-basic"]).toBeGreaterThanOrEqual(Math.ceil(usdToCoins(usd)));
  });

  it("treats optional embedding cached tokens as part of the input count", () => {
    expect(estimateCostUsd("openai-embedding", { inputTokens: 1_000_000, outputTokens: 0 })).toBe(0.02);
    expect(estimateCostUsd("openai-embedding", { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 1_000_000 })).toBe(0.02);
  });

  it("rounds to six decimal places and ignores negative counts", () => {
    expect(estimateCostUsd("openai-embedding", { inputTokens: 1, outputTokens: 0 })).toBe(0);
    expect(estimateCostUsd("sonnet", { inputTokens: -5, outputTokens: -5 })).toBe(0);
  });

  it("converts USD to coins at about NGN 1 of cost per coin", () => {
    expect(usdToCoins(1)).toBeCloseTo(PRICING_DEFAULTS.ngnPerUsd);
  });
});

describe("defaults", () => {
  it("has a cost for every action and the spec's placeholders", () => {
    for (const action of ACTION_IDS) expect(typeof ACTION_COST_DEFAULTS[action]).toBe("number");
    expect(ACTION_COST_DEFAULTS["it-report"]).toBe(1800);
    expect(ACTION_COST_DEFAULTS["full-paper"]).toBe(2500);
    expect(ACTION_COST_DEFAULTS["full-project"]).toBe(4000);
    expect(ACTION_COST_DEFAULTS.presentation).toBeGreaterThanOrEqual(400);
    expect(ACTION_COST_DEFAULTS.correction).toBeGreaterThanOrEqual(10);
    expect(ACTION_COST_DEFAULTS.correction).toBeLessThanOrEqual(40);
    expect(ACTION_COST_DEFAULTS.search).toBe(0);
    expect(ACTION_COST_DEFAULTS["export-pdf"]).toBe(0);
  });

  it("has the spec's packages, top-ups and monthly plans", () => {
    const byId = Object.fromEntries(PACKAGE_DEFAULTS.map((p) => [p.id, p]));
    expect(byId.siwes).toMatchObject({ priceMinor: 500_000, coins: 3_500, currency: "NGN" });
    expect(byId.seminar).toMatchObject({ priceMinor: 700_000, coins: 5_000 });
    expect(byId.project).toMatchObject({ priceMinor: 1_000_000, coins: 7_500 });
    expect(byId.intl_student).toMatchObject({ kind: "subscription", currency: "USD", priceMinor: 1_000, coins: 5_000 });
    expect(byId.intl_pro).toMatchObject({ currency: "NGN", priceMinor: 1_000_000, coins: 8_000 });
    expect(byId.topup_ngn_5000).toMatchObject({ priceMinor: 500_000, coins: 2_600 });
    expect(byId.topup_usd_2).toMatchObject({ priceMinor: 200, coins: 1_000 });
    for (const pkg of PACKAGE_DEFAULTS.filter((p) => p.kind === "package")) {
      expect(pkg.coins).toBeGreaterThanOrEqual(ACTION_COST_DEFAULTS[pkg.mainActions[0]]);
    }
  });

  it("has the pricing rules", () => {
    expect(PRICING_DEFAULTS).toMatchObject({ bundleDiscountPct: 15, groupSeatPct: 80, groupMinMembers: 3, groupMaxMembers: 10, vatRate: 0.075, vatOnUsd: false, referralPct: 15, refundWindowDays: 7, payoutMinimumKobo: 500_000, payoutReferralOnly: true, inactivityMonths: 18, maxDevices: 2 });
    expect(PRICING_DEFAULTS.reminderThresholds).toEqual([50, 30]);
  });

  it("defines the Free tier and the paid tier", () => {
    expect(PLAN_DEFAULTS.free).toMatchObject({ freeWallet: 1050, slideCap: 5, uploadKinds: ["pdf"], exportFormats: ["pdf"], exportWatermark: true, documentPreview: true });
    expect(PLAN_DEFAULTS.free.documentKinds).toContain("presentation");
    expect(PLAN_DEFAULTS.free.documentKinds).not.toContain("full-higher-degree");
    expect(PLAN_DEFAULTS.paid).toMatchObject({ exportFormats: ["pdf", "docx", "citations"], exportWatermark: false, versionHistory: true, documentPreview: false });
  });
});

describe("actionForOutput", () => {
  it("maps outputs to coin actions, with the short review on Free", () => {
    expect(actionForOutput("lit-review", undefined, PLAN_DEFAULTS.free)).toBe("lit-review-short");
    expect(actionForOutput("lit-review", undefined, PLAN_DEFAULTS.paid)).toBe("lit-review");
    expect(actionForOutput("background", undefined, PLAN_DEFAULTS.free)).toBe("background");
    expect(actionForOutput("summary", "detailed", PLAN_DEFAULTS.paid)).toBe("summary-detailed");
    expect(actionForOutput("summary", undefined, PLAN_DEFAULTS.paid)).toBe("summary-basic");
    expect(actionForOutput("qa", undefined, PLAN_DEFAULTS.paid)).toBe("qa");
  });

  it("groups next-step prices", () => {
    const plan = { id: "free", freeDocumentShort: true };
    const prices = Object.fromEntries(nextStepActions(plan).map((a) => [a, { coins: ACTION_COST_DEFAULTS[a], blocked: null }]));
    const pricing = toNextStepPricing(plan, prices);
    expect(pricing["lit-review"].coins).toBe(ACTION_COST_DEFAULTS["lit-review-short"]);
    expect(pricing.summary.academic.coins).toBe(ACTION_COST_DEFAULTS["summary-academic"]);
    expect(pricing.qa.coins).toBe(ACTION_COST_DEFAULTS.qa);
  });
});
