import { beforeEach, describe, expect, it, vi } from "vitest";
import { OUTPUT_COPY } from "@/lib/copy";

const mocks = vi.hoisted(() => ({ generation: { updateMany: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db: { generation: mocks.generation } }));

import { expireStaleGenerations, isStaleGeneration, STALE_MS } from "../stale";

const NOW = new Date("2026-10-03T12:00:00Z");

beforeEach(() => {
  mocks.generation.updateMany.mockResolvedValue({ count: 2 });
});

describe("interrupted generations", () => {
  it("treats pending or unfinished rows older than 15 minutes as interrupted", () => {
    expect(STALE_MS).toBe(15 * 60 * 1000);
    const old = new Date(NOW.getTime() - STALE_MS - 1);
    const recent = new Date(NOW.getTime() - 60_000);
    expect(isStaleGeneration({ status: "pending", updatedAt: old }, NOW.getTime())).toBe(true);
    expect(isStaleGeneration({ status: "streaming", updatedAt: old }, NOW.getTime())).toBe(true);
    expect(isStaleGeneration({ status: "validating", updatedAt: old }, NOW.getTime())).toBe(true);
    expect(isStaleGeneration({ status: "streaming", updatedAt: recent }, NOW.getTime())).toBe(false);
    expect(isStaleGeneration({ status: "complete", updatedAt: old }, NOW.getTime())).toBe(false);
  });

  it("marks them failed with the neutral message, scoped when asked", async () => {
    await expect(expireStaleGenerations(NOW, { projectId: "p1", userId: "u1" })).resolves.toEqual({ expired: 2 });
    expect(mocks.generation.updateMany).toHaveBeenCalledWith({
      where: {
        projectId: "p1",
        userId: "u1",
        status: { in: ["pending", "streaming", "validating"] },
        updatedAt: { lt: new Date(NOW.getTime() - STALE_MS) },
      },
      data: { status: "failed", error: OUTPUT_COPY.stale },
    });
    expect(OUTPUT_COPY.stale).toBe("This document could not be completed. Please try again.");
  });
});
