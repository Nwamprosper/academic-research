import { beforeEach, describe, expect, it, vi } from "vitest";

const user = { findUnique: vi.fn(), updateMany: vi.fn() };
vi.mock("@/lib/db", () => ({ db: { user } }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const { touchLastSeen } = await import("../data");

const MIN = 60_000;

describe("touchLastSeen", () => {
  beforeEach(() => {
    user.findUnique.mockReset();
    user.updateMany.mockReset();
  });

  it("does not write within the 10-minute throttle", async () => {
    const row = { lastSeenAt: new Date(Date.now() - 3 * MIN), lastVisitAt: null };
    user.findUnique.mockResolvedValue(row);
    expect(await touchLastSeen("u-throttle")).toEqual(row);
    expect(user.updateMany).not.toHaveBeenCalled();
  });

  it("starts a new visit with a conditional update on the value read", async () => {
    const lastSeenAt = new Date(Date.now() - 3 * 60 * MIN);
    user.findUnique.mockResolvedValue({ lastSeenAt, lastVisitAt: null });
    user.updateMany.mockResolvedValue({ count: 1 });
    const state = await touchLastSeen("u-new-visit");
    expect(state?.lastVisitAt).toEqual(lastSeenAt);
    const call = user.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: "u-new-visit", lastSeenAt });
    expect(call.data.lastVisitAt).toEqual(lastSeenAt);
  });

  it("re-reads instead of moving lastVisitAt twice when a concurrent request won", async () => {
    const lastSeenAt = new Date(Date.now() - 3 * 60 * MIN);
    const winner = { lastSeenAt: new Date(), lastVisitAt: lastSeenAt };
    user.findUnique.mockResolvedValueOnce({ lastSeenAt, lastVisitAt: null }).mockResolvedValueOnce(winner);
    user.updateMany.mockResolvedValue({ count: 0 });
    expect(await touchLastSeen("u-race")).toEqual(winner);
  });

  it("returns null for a missing user", async () => {
    user.findUnique.mockResolvedValue(null);
    expect(await touchLastSeen("u-missing")).toBeNull();
  });
});
