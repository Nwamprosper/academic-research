import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  db: { rateLimitHit: { count: vi.fn(async () => 0), create: vi.fn(), deleteMany: vi.fn(async () => ({ count: 4 })) } },
}));

vi.mock("@/lib/db", () => ({ db: mocks.db }));

import { clearRateHits, deleteOldRateHits, HIT_RETENTION_MS, isRateLimited, RATE_LIMITS, rateKey, takeRateHit } from "../rate-limit";

beforeEach(() => vi.clearAllMocks());

describe("rate limits", () => {
  it("keys by limit and a hash of the subject, never the raw value, ignoring case", () => {
    const key = rateKey("loginEmail", "Ada@Example.com");
    expect(key.startsWith("loginEmail:")).toBe(true);
    expect(key).not.toContain("ada");
    expect(rateKey("loginEmail", "ada@example.com ")).toBe(key);
    expect(rateKey("resetEmail", "ada@example.com")).not.toBe(key);
  });

  it("counts hits inside the window only", async () => {
    const now = Date.UTC(2026, 9, 8, 12, 0, 0);
    await isRateLimited("loginEmail", "ada@example.com", now);
    expect(mocks.db.rateLimitHit.count).toHaveBeenCalledWith({
      where: { key: rateKey("loginEmail", "ada@example.com"), createdAt: { gt: new Date(now - RATE_LIMITS.loginEmail.windowMs) } },
    });
  });

  it("records a hit under the limit and refuses without recording at the limit", async () => {
    mocks.db.rateLimitHit.count.mockResolvedValueOnce(RATE_LIMITS.writing.limit - 1);
    expect(await takeRateHit("writing", "u1")).toBe(true);
    expect(mocks.db.rateLimitHit.create).toHaveBeenCalledTimes(1);

    mocks.db.rateLimitHit.count.mockResolvedValueOnce(RATE_LIMITS.writing.limit);
    expect(await takeRateHit("writing", "u1")).toBe(false);
    expect(mocks.db.rateLimitHit.create).toHaveBeenCalledTimes(1);
  });

  it("never limits or records a missing subject", async () => {
    expect(await isRateLimited("loginIp", null)).toBe(false);
    expect(await takeRateHit("register", null)).toBe(true);
    expect(mocks.db.rateLimitHit.count).not.toHaveBeenCalled();
    expect(mocks.db.rateLimitHit.create).not.toHaveBeenCalled();
  });

  it("clears a subject's hits and deletes hits older than the retention", async () => {
    await clearRateHits("loginEmail", "ada@example.com");
    expect(mocks.db.rateLimitHit.deleteMany).toHaveBeenCalledWith({ where: { key: rateKey("loginEmail", "ada@example.com") } });
    const now = new Date("2026-10-08T12:00:00Z");
    expect(await deleteOldRateHits(now)).toBe(4);
    expect(mocks.db.rateLimitHit.deleteMany).toHaveBeenLastCalledWith({ where: { createdAt: { lt: new Date(now.getTime() - HIT_RETENTION_MS) } } });
  });

  it("keeps hits long enough for every window", () => {
    for (const { windowMs } of Object.values(RATE_LIMITS)) expect(windowMs).toBeLessThanOrEqual(HIT_RETENTION_MS);
  });
});
