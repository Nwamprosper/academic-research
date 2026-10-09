import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order, Prisma } from "@/generated/prisma/client";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/billing/gate", () => ({ creditCoins: vi.fn(), lockWallet: vi.fn() }));
vi.mock("@/lib/billing/config", () => ({
  getPackage: vi.fn(),
  getPricing: vi.fn(async () => ({ groupMinMembers: 3, groupMaxMembers: 10, groupRiskMedium: 40, groupRiskHigh: 70, groupSharedDeviceHold: 3 })),
}));

import { seatPaid } from "../service";

const HOUR = 60 * 60 * 1000;

function makeTx(group: { paidCount: number; status: string; expiresAt: Date }) {
  const row = { id: "g1", flagged: false, flagReason: null, reviewedAt: null, ...group };
  return {
    $queryRaw: vi.fn(async () => []),
    groupSeat: {
      findUnique: vi.fn(async () => ({ id: "s1", groupId: "g1" })),
      findMany: vi.fn(async () => []),
      update: vi.fn(),
    },
    group: { findUniqueOrThrow: vi.fn(async () => row), update: vi.fn() },
    payment: { findFirst: vi.fn(async () => ({ payerFingerprint: "card-1" })) },
    entitlement: { upsert: vi.fn() },
  };
}

const order = { id: "o1", userId: "u1", groupSeatId: "s1", items: [{ packageId: "project", coins: 5000 }] } as unknown as Order;
const run = (tx: ReturnType<typeof makeTx>) => seatPaid(tx as unknown as Prisma.TransactionClient, order);

beforeEach(() => vi.clearAllMocks());

describe("seatPaid", () => {
  it("counts a seat paid while the group still accepts seats", async () => {
    const tx = makeTx({ paidCount: 4, status: "open", expiresAt: new Date(Date.now() + HOUR) });
    await run(tx);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.groupSeat.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "paid", orderId: "o1" }) }));
    expect(tx.entitlement.upsert).toHaveBeenCalledTimes(1);
    expect(tx.group.update).toHaveBeenCalledTimes(1);
  });

  it("marks a seat late when the group filled before the payment arrived", async () => {
    const tx = makeTx({ paidCount: 10, status: "full", expiresAt: new Date(Date.now() + HOUR) });
    await run(tx);
    expect(tx.groupSeat.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "late", orderId: "o1" }) }));
    expect(tx.entitlement.upsert).toHaveBeenCalledTimes(1);
    expect(tx.group.update).not.toHaveBeenCalled();
  });

  it("marks a seat late when the window ended before the payment arrived", async () => {
    const tx = makeTx({ paidCount: 5, status: "open", expiresAt: new Date(Date.now() - HOUR) });
    await run(tx);
    expect(tx.groupSeat.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "late" }) }));
  });
});
