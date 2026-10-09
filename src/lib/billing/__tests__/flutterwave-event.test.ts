import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  webhookFind: vi.fn(),
  webhookCreate: vi.fn(),
  paymentFind: vi.fn(),
  settle: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: { webhookEvent: { findUnique: mocks.webhookFind, create: mocks.webhookCreate }, payment: { findUnique: mocks.paymentFind } },
}));
vi.mock("@/lib/admin/alerts", () => ({ raiseAlert: vi.fn() }));
vi.mock("../fulfil", () => ({ settlePayment: mocks.settle, renewSubscription: vi.fn() }));
vi.mock("../flutterwave/client", async () => ({
  ...(await vi.importActual<object>("../flutterwave/client")),
  verifyTransaction: mocks.verify,
  listSubscriptions: vi.fn(),
}));

import { applyFlutterwaveEvent } from "../flutterwave/apply";

const tx = { id: 77, tx_ref: "ref-1", status: "successful", amount: 10, currency: "USD", customer: { email: "a@b.co" } };

beforeEach(() => {
  mocks.webhookFind.mockResolvedValue(null);
  mocks.webhookCreate.mockResolvedValue({});
  mocks.paymentFind.mockResolvedValue({ id: "p1", order: { kind: "subscription", userId: null } });
  mocks.verify.mockResolvedValue(tx);
});

describe("applyFlutterwaveEvent", () => {
  it("records a settled charge so a repeat is skipped", async () => {
    mocks.settle.mockResolvedValue({ status: "applied", kind: "subscription" });
    await applyFlutterwaveEvent("charge.completed", { id: 77 });
    expect(mocks.webhookCreate).toHaveBeenCalledTimes(1);
  });

  it("does not record a charge that is still pending, so its later event is processed", async () => {
    mocks.settle.mockResolvedValue({ status: "pending" });
    await applyFlutterwaveEvent("charge.completed", { id: 77 });
    expect(mocks.webhookCreate).not.toHaveBeenCalled();
  });

  it("ignores an event it has already recorded", async () => {
    mocks.webhookFind.mockResolvedValue({ id: "e1" });
    await applyFlutterwaveEvent("charge.completed", { id: 77 });
    expect(mocks.verify).not.toHaveBeenCalled();
  });
});
