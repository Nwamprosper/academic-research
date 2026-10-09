import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
  const tx = { configChange: { create: vi.fn() }, siteConfig: { upsert: vi.fn() } };
  return {
    tx,
    findUnique: vi.fn(async () => null),
    recordAudit: vi.fn(),
    clearFeedback: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({
  db: {
    siteConfig: { findUnique: mocks.findUnique },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(mocks.tx),
  },
}));
vi.mock("../audit", () => ({ recordAudit: mocks.recordAudit }));
vi.mock("@/lib/billing/config", () => ({ clearBillingConfigCache: vi.fn() }));
vi.mock("@/lib/flags", () => ({ clearFlagCache: vi.fn(), FLAG_DEFAULTS: {}, FLAG_KEYS: [] }));
vi.mock("@/lib/feedback/config", () => ({ clearFeedbackConfigCache: mocks.clearFeedback }));

import { PROMPT_RULES_DEFAULTS } from "@/lib/feedback/config-schema";
import { setFeedbackSetting } from "../service";

const admin = { id: "a1", email: "owner@libresci.com" };

beforeEach(() => vi.clearAllMocks());

describe("setFeedbackSetting", () => {
  it("refuses unknown keys and invalid values without writing", async () => {
    expect(await setFeedbackSetting("pricing", {}, admin)).toEqual({ ok: false, error: "UNKNOWN" });
    expect(await setFeedbackSetting("captionTemplates", ["Share for 50 bonus coins!"], admin)).toEqual({ ok: false, error: "INVALID" });
    expect(mocks.tx.configChange.create).not.toHaveBeenCalled();
    expect(mocks.tx.siteConfig.upsert).not.toHaveBeenCalled();
  });

  it("saves a valid change as a versioned, audited site setting and refreshes the cache", async () => {
    const rules = { ...PROMPT_RULES_DEFAULTS, retryAfterDays: 10 };
    expect(await setFeedbackSetting("promptRules", rules, admin)).toEqual({ ok: true, scheduled: false });
    expect(mocks.tx.configChange.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ kind: "site", key: "feedback.promptRules", before: { value: PROMPT_RULES_DEFAULTS }, after: { value: rules }, status: "applied" }),
    });
    expect(mocks.tx.siteConfig.upsert).toHaveBeenCalledWith({ where: { key: "feedback.promptRules" }, create: { key: "feedback.promptRules", value: rules }, update: { value: rules } });
    expect(mocks.recordAudit).toHaveBeenCalledWith(admin, expect.objectContaining({ action: "config.site", targetId: "feedback.promptRules" }), mocks.tx);
    expect(mocks.clearFeedback).toHaveBeenCalled();
  });
});
