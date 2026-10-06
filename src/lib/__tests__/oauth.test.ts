import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tx = {
    verificationToken: { updateMany: vi.fn() },
    passwordResetToken: { updateMany: vi.fn() },
    user: { update: vi.fn() },
    account: { create: vi.fn() },
  };
  return {
    tx,
    db: {
      account: { findUnique: vi.fn(), create: vi.fn() },
      user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    },
  };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));

import { linkOAuthAccount } from "../oauth";

const identity = {
  provider: "google",
  providerAccountId: "g-123",
  email: "Ada@Example.com",
  emailVerified: true,
  name: "ada lovelace",
  image: "https://img/ada.png",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.account.findUnique.mockResolvedValue(null);
  mocks.db.$transaction.mockImplementation(async (fn) => fn(mocks.tx));
});

describe("linkOAuthAccount", () => {
  it("clears the password and pending tokens before linking to an unverified account", async () => {
    mocks.db.user.findUnique.mockResolvedValue({ id: "u1", email: "ada@example.com", emailVerified: null, image: null, passwordHash: "hash" });

    await expect(linkOAuthAccount(identity)).resolves.toEqual({ ok: true, userId: "u1" });

    expect(mocks.db.user.findUnique).toHaveBeenCalledWith({ where: { email: "ada@example.com" } });
    expect(mocks.tx.verificationToken.updateMany).toHaveBeenCalledWith({
      where: { userId: "u1", usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    expect(mocks.tx.passwordResetToken.updateMany).toHaveBeenCalledWith({
      where: { userId: "u1", usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    const update = mocks.tx.user.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: "u1" });
    expect(update.data.passwordHash).toBeNull();
    expect(update.data.emailVerified).toBeInstanceOf(Date);
    expect(update.data.image).toBe("https://img/ada.png");
    expect(mocks.tx.account.create).toHaveBeenCalledWith({ data: { userId: "u1", provider: "google", providerAccountId: "g-123" } });
    expect(mocks.db.account.create).not.toHaveBeenCalled();
  });

  it("links a verified account as before, keeping the password", async () => {
    mocks.db.user.findUnique.mockResolvedValue({
      id: "u2",
      email: "ada@example.com",
      emailVerified: new Date("2026-10-01"),
      image: "existing.png",
      passwordHash: "hash",
    });

    await expect(linkOAuthAccount(identity)).resolves.toEqual({ ok: true, userId: "u2" });

    expect(mocks.db.$transaction).not.toHaveBeenCalled();
    expect(mocks.db.account.create).toHaveBeenCalledWith({ data: { userId: "u2", provider: "google", providerAccountId: "g-123" } });
    expect(mocks.db.user.update).not.toHaveBeenCalled();
    expect(mocks.tx.user.update).not.toHaveBeenCalled();
  });

  it("returns the linked user when the identity is already linked, ending any re-verification", async () => {
    mocks.db.account.findUnique.mockResolvedValue({ userId: "u3" });
    await expect(linkOAuthAccount(identity)).resolves.toEqual({ ok: true, userId: "u3" });
    expect(mocks.db.user.findUnique).not.toHaveBeenCalled();
    expect(mocks.db.user.updateMany).toHaveBeenCalledWith({ where: { id: "u3", reverifyRequiredAt: { not: null } }, data: { reverifyRequiredAt: null } });
  });

  it("never links by an email the provider did not verify", async () => {
    mocks.db.user.findUnique.mockResolvedValue({ id: "u4" });
    await expect(linkOAuthAccount({ ...identity, emailVerified: false })).resolves.toEqual({ ok: false, error: "OAuthAccountNotLinked" });
    expect(mocks.db.account.create).not.toHaveBeenCalled();
    expect(mocks.db.$transaction).not.toHaveBeenCalled();
  });

  it("creates a verified user when no account exists", async () => {
    mocks.db.user.findUnique.mockResolvedValue(null);
    mocks.db.user.create.mockResolvedValue({ id: "u5" });
    await expect(linkOAuthAccount(identity)).resolves.toEqual({ ok: true, userId: "u5" });
    const data = mocks.db.user.create.mock.calls[0][0].data;
    expect(data.email).toBe("ada@example.com");
    expect(data.emailVerified).toBeInstanceOf(Date);
    expect(data.name).toBe("Ada Lovelace");
  });
});
