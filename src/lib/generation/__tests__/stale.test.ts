import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ generation: { updateMany: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db: { generation: mocks.generation } }));

import { OUTPUT_COPY } from "@/lib/copy";
import { expireStaleGenerations, isStaleGeneration, MAX_AUTO_ATTEMPTS, STALE_MS } from "../stale";

const NOW = new Date("2026-10-03T12:00:00Z");

beforeEach(() => {
  mocks.generation.updateMany.mockResolvedValue({ count: 2 });
});

describe("interrupted generations", () => {
  it("treats pending or unfinished rows older than 6 minutes as interrupted", () => {
    expect(STALE_MS).toBe(6 * 60 * 1000);
    const old = new Date(NOW.getTime() - STALE_MS - 1);
    const recent = new Date(NOW.getTime() - 60_000);
    expect(isStaleGeneration({ status: "pending", updatedAt: old }, NOW.getTime())).toBe(true);
    expect(isStaleGeneration({ status: "streaming", updatedAt: old }, NOW.getTime())).toBe(true);
    expect(isStaleGeneration({ status: "validating", updatedAt: old }, NOW.getTime())).toBe(true);
    expect(isStaleGeneration({ status: "streaming", updatedAt: recent }, NOW.getTime())).toBe(false);
    expect(isStaleGeneration({ status: "complete", updatedAt: old }, NOW.getTime())).toBe(false);
  });

  it("pauses them (keeping finished sections) instead of failing them, scoped when asked", async () => {
    await expect(expireStaleGenerations(NOW, { projectId: "p1", userId: "u1" })).resolves.toEqual({ expired: 2, failed: 2 });
    // Jobs interrupted too often end as failed first; the rest are paused, each with a reason.
    expect(mocks.generation.updateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: expect.objectContaining({ attempts: { gte: MAX_AUTO_ATTEMPTS } }), data: { status: "failed", error: OUTPUT_COPY.tookTooLong } }));
    expect(mocks.generation.updateMany).toHaveBeenLastCalledWith({
      where: {
        projectId: "p1",
        userId: "u1",
        status: { in: ["pending", "streaming", "validating"] },
        OR: [
          { lastHeartbeat: { lt: new Date(NOW.getTime() - STALE_MS) } },
          { lastHeartbeat: null, updatedAt: { lt: new Date(NOW.getTime() - STALE_MS) } },
        ],
      },
      data: { status: "paused", error: OUTPUT_COPY.interrupted },
    });
  });
});
