import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRICING_DEFAULTS } from "@/lib/billing/defaults";

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  rateOk: true,
  calls: [] as { userId: string; input: Record<string, unknown> }[],
  result: { ok: true, id: "w1", created: true } as Record<string, unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/security/rate-limit", () => ({ takeRateHit: async () => state.rateOk }));
vi.mock("@/lib/billing/config", () => ({ getPricing: async () => PRICING_DEFAULTS }));
vi.mock("@/lib/withdrawals/service", () => ({
  parseNairaToKobo: (raw: string) => (/^\d+$/.test(raw) ? Number(raw) * 100 : null),
  requestWithdrawal: async (userId: string, input: Record<string, unknown>) => {
    state.calls.push({ userId, input });
    return state.result;
  },
}));

import { requestWithdrawalAction } from "../withdrawals";

const ACCOUNT = "0123456789";
const form = (over: Record<string, string> = {}) => {
  const f = new FormData();
  const base = { bank: "Access Bank", accountNumber: ACCOUNT, accountName: "Ada Obi", amount: "5000", key: "key-12345678", ...over };
  for (const [k, v] of Object.entries(base)) f.set(k, v);
  return f;
};

beforeEach(() => {
  state.user = { id: "u1" };
  state.rateOk = true;
  state.calls = [];
  state.result = { ok: true, id: "w1", created: true };
});

describe("requestWithdrawalAction", () => {
  it("needs a signed-in user", async () => {
    state.user = null;
    expect(await requestWithdrawalAction({}, form())).toEqual({ error: "Please sign in again." });
    expect(state.calls).toHaveLength(0);
  });

  it("is rate limited", async () => {
    state.rateOk = false;
    const result = await requestWithdrawalAction({}, form());
    expect(result.error).toMatch(/too many/i);
    expect(state.calls).toHaveLength(0);
  });

  it("always acts for the signed-in user, even if the form names someone else", async () => {
    await requestWithdrawalAction({}, form({ userId: "u2" }));
    expect(state.calls).toEqual([{ userId: "u1", input: expect.objectContaining({ amountKobo: 500_000, accountNumber: ACCOUNT }) }]);
  });

  it("rejects a non-numeric amount before reaching the service", async () => {
    expect((await requestWithdrawalAction({}, form({ amount: "abc" }))).error).toMatch(/amount/i);
    expect(state.calls).toHaveLength(0);
  });

  it("explains the minimum and open-request errors", async () => {
    state.result = { ok: false, error: "MINIMUM" };
    expect((await requestWithdrawalAction({}, form())).error).toMatch(/5,000/);
    state.result = { ok: false, error: "OPEN_REQUEST" };
    expect((await requestWithdrawalAction({}, form())).error).toMatch(/in progress/i);
  });

  it("never returns or logs the account number", async () => {
    const spies = (["log", "warn", "error", "info"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    state.result = { ok: false, error: "FAILED" };
    const failed = await requestWithdrawalAction({}, form());
    state.result = { ok: true, id: "w1", created: true };
    const sent = await requestWithdrawalAction({}, form());
    expect(JSON.stringify([failed, sent])).not.toContain(ACCOUNT);
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain(ACCOUNT);
  });
});
