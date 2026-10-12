import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ service: [] as string[], permissions: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin/access", () => ({
  requireAdmin: async (opts: unknown) => {
    calls.permissions.push(opts);
    if (!calls.permissions.length || (globalThis as { __notAdmin?: boolean }).__notAdmin) throw new Error("FORBIDDEN");
    return { id: "a1", email: "owner@example.com" };
  },
}));
vi.mock("@/lib/withdrawals/service", () => ({
  approveWithdrawal: async () => (calls.service.push("approve"), { ok: true }),
  rejectWithdrawal: async () => (calls.service.push("reject"), { ok: true }),
  markWithdrawalPaid: async () => (calls.service.push("paid"), { ok: true }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

import { approveWithdrawalAction, markWithdrawalPaidAction, rejectWithdrawalAction } from "../admin-withdrawals";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

beforeEach(() => {
  calls.service = [];
  calls.permissions = [];
  (globalThis as { __notAdmin?: boolean }).__notAdmin = false;
});

describe("admin withdrawal actions", () => {
  it("require the money permission before touching a request", async () => {
    await expect(approveWithdrawalAction(form({ id: "w1" }))).rejects.toThrow(/REDIRECT/);
    await expect(rejectWithdrawalAction(form({ id: "w1", reason: "No match" }))).rejects.toThrow(/REDIRECT/);
    await expect(markWithdrawalPaidAction(form({ id: "w1", reference: "R1" }))).rejects.toThrow(/REDIRECT/);
    expect(calls.permissions).toEqual([{ permission: "money" }, { permission: "money" }, { permission: "money" }]);
    expect(calls.service).toEqual(["approve", "reject", "paid"]);
  });

  it("do nothing when the caller is not an admin", async () => {
    (globalThis as { __notAdmin?: boolean }).__notAdmin = true;
    await expect(approveWithdrawalAction(form({ id: "w1" }))).rejects.toThrow("FORBIDDEN");
    await expect(markWithdrawalPaidAction(form({ id: "w1" }))).rejects.toThrow("FORBIDDEN");
    expect(calls.service).toEqual([]);
  });
});
