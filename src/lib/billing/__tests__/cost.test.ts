import { describe, expect, it } from "vitest";
import { actionForOutput, nextStepActions, toNextStepPricing } from "../actions";
import { estimateCostUsd, usdToCoins } from "../cost";
import { ACTION_COST_DEFAULTS, ACTION_IDS, MODEL_PRICES_USD_PER_MTOK, PLAN_DEFAULTS } from "../defaults";

describe("estimateCostUsd", () => {
  it("prices Opus input and output per million tokens", () => {
    expect(estimateCostUsd("opus", { inputTokens: 1_000_000, outputTokens: 0 })).toBe(5);
    expect(estimateCostUsd("opus", { inputTokens: 0, outputTokens: 1_000_000 })).toBe(25);
    expect(estimateCostUsd("opus", { inputTokens: 20_000, outputTokens: 4_000 })).toBe(0.2);
  });

  it("prices Anthropic cache reads and writes on top of input tokens", () => {
    // 10,000 cache reads at 10% and 10,000 cache writes at 125% of USD 2 per million.
    expect(estimateCostUsd("sonnet", { inputTokens: 0, outputTokens: 0, cacheReadTokens: 10_000, cacheWriteTokens: 10_000 })).toBe(
      0.027,
    );
  });

  it("needs only the Claude tiers and the optional embedding tier", () => {
    expect(Object.keys(MODEL_PRICES_USD_PER_MTOK).sort()).toEqual(["openai-embedding", "opus", "sonnet"]);
  });

  it("covers a Sonnet basic summary with the summary-basic coin cost", () => {
    const usd = estimateCostUsd("sonnet", { inputTokens: 3_000, outputTokens: 600 });
    expect(usd).toBe(0.012);
    expect(usdToCoins(usd)).toBeCloseTo(2.4);
    expect(ACTION_COST_DEFAULTS["summary-basic"]).toBe(3);
    expect(ACTION_COST_DEFAULTS["summary-basic"]).toBeGreaterThanOrEqual(Math.ceil(usdToCoins(usd)));
  });

  it("treats optional embedding cached tokens as part of the input count", () => {
    const uncached = estimateCostUsd("openai-embedding", { inputTokens: 1_000_000, outputTokens: 0 });
    const cached = estimateCostUsd("openai-embedding", { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 1_000_000 });
    expect(uncached).toBe(0.02);
    expect(cached).toBe(0.02);
  });

  it("rounds to six decimal places and ignores negative counts", () => {
    expect(estimateCostUsd("openai-embedding", { inputTokens: 1, outputTokens: 0 })).toBe(0);
    expect(estimateCostUsd("sonnet", { inputTokens: -5, outputTokens: -5 })).toBe(0);
  });

  it("converts USD to coins", () => {
    expect(usdToCoins(0.3)).toBeCloseTo(60);
  });
});

describe("defaults", () => {
  it("has a cost for every action and the planned starting values", () => {
    for (const action of ACTION_IDS) expect(typeof ACTION_COST_DEFAULTS[action]).toBe("number");
    expect(ACTION_COST_DEFAULTS["lit-review"]).toBe(60);
    expect(ACTION_COST_DEFAULTS["lit-review-short"]).toBe(35);
    expect(ACTION_COST_DEFAULTS.correction).toBe(3);
    expect(PLAN_DEFAULTS.student).toMatchObject({ priceKobo: 750_000, dailyCap: 80, monthlyPool: 500, topicLimit: 5 });
    expect(PLAN_DEFAULTS.pro).toMatchObject({ priceKobo: 2_250_000, dailyCap: 250, monthlyPool: 2000, topicLimit: null, versionHistory: true });
    expect(PLAN_DEFAULTS.free).toMatchObject({
      freeWallet: 60,
      weeklyTopUp: 15,
      freeBalanceCap: 100,
      topicLimit: 2,
      uploadKinds: ["pdf"],
      pdfPerMonth: 1,
      maxFileBytes: 5 * 1024 * 1024,
      exportFormats: ["pdf"],
      exportWatermark: true,
      documentPreview: true,
    });
    expect(PLAN_DEFAULTS.free.documentKinds).not.toContain("presentation");
    expect(PLAN_DEFAULTS.free.documentKinds).not.toContain("full-higher-degree");
    expect(PLAN_DEFAULTS.student).toMatchObject({ semesterPriceKobo: 3_600_000, exportFormats: ["pdf", "docx"] });
    expect(PLAN_DEFAULTS.pro).toMatchObject({ semesterPriceKobo: 10_800_000, exportFormats: ["pdf", "docx", "citations"] });
  });

  it("gives every paid plan both a daily cap and a monthly pool", () => {
    for (const plan of Object.values(PLAN_DEFAULTS)) {
      expect(plan.dailyCap == null).toBe(plan.monthlyPool == null);
    }
  });
});

describe("actionForOutput", () => {
  it("maps outputs to coin actions, with the short review on Free", () => {
    expect(actionForOutput("lit-review", undefined, PLAN_DEFAULTS.free)).toBe("lit-review-short");
    expect(actionForOutput("lit-review", undefined, PLAN_DEFAULTS.student)).toBe("lit-review");
    expect(actionForOutput("background", undefined, PLAN_DEFAULTS.free)).toBe("background");
    expect(actionForOutput("summary", "detailed", PLAN_DEFAULTS.pro)).toBe("summary-detailed");
    expect(actionForOutput("summary", undefined, PLAN_DEFAULTS.pro)).toBe("summary-basic");
    expect(actionForOutput("qa", undefined, PLAN_DEFAULTS.pro)).toBe("qa");
  });

  it("groups next-step prices", () => {
    const plan = { id: "free", freeDocumentShort: true };
    const prices = Object.fromEntries(nextStepActions(plan).map((a) => [a, { coins: ACTION_COST_DEFAULTS[a], blocked: null }]));
    const pricing = toNextStepPricing(plan, prices);
    expect(pricing["lit-review"].coins).toBe(35);
    expect(pricing.summary.academic.coins).toBe(5);
    expect(pricing.qa.coins).toBe(5);
  });
});
