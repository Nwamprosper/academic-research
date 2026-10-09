import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  db: {
    user: { update: vi.fn((args: unknown) => ({ op: "user.update", args })) },
    userDevice: { updateMany: vi.fn((args: unknown) => ({ op: "userDevice.updateMany", args })) },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  },
}));

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/billing/config", () => ({ getPricing: vi.fn() }));

import { signOutEverywhere } from "../devices";

beforeEach(() => vi.clearAllMocks());

describe("signOutEverywhere", () => {
  it("ends every session and asks for the email address and phone number again", async () => {
    await signOutEverywhere("u1");
    const { where, data } = mocks.db.user.update.mock.calls[0][0] as { where: unknown; data: Record<string, unknown> };
    expect(where).toEqual({ id: "u1" });
    expect(data.sessionVersion).toEqual({ increment: 1 });
    expect(data.reverifyRequiredAt).toBeInstanceOf(Date);
    expect(data.phoneVerifiedAt).toBeNull();
    expect(data).not.toHaveProperty("phone");
    expect(mocks.db.userDevice.updateMany).toHaveBeenCalledWith({ where: { userId: "u1", revokedAt: null }, data: { revokedAt: data.reverifyRequiredAt } });
    expect(mocks.db.$transaction).toHaveBeenCalledTimes(1);
  });
});
