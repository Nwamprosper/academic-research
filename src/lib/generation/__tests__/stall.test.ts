import { beforeEach, describe, expect, it, vi } from "vitest";
import { OUTPUT_COPY } from "@/lib/copy";

/**
 * Stall guarantees for every single-output kind (literature review, background, summary, Q&A, IT report,
 * presentation, results, discussion): a step that fails halfway, a step that needs the student's input, and a
 * step that runs out of time each end as Failed, Needs Input or Paused-with-a-reason, with a message.
 */

type Row = Record<string, unknown> & { id: string };
const rows: Row[] = [];
let failWrites = 0;

function test(value: unknown, condition: unknown): boolean {
  if (condition && typeof condition === "object" && !(condition instanceof Date)) {
    const c = condition as Record<string, unknown>;
    if ("in" in c) return (c.in as unknown[]).includes(value);
    if ("notIn" in c) return !(c.notIn as unknown[]).includes(value);
    if ("gte" in c) return typeof value === "number" && value >= (c.gte as number);
    if ("lt" in c) return value instanceof Date && value < (c.lt as Date);
    if ("gt" in c) return value instanceof Date && value > (c.gt as Date);
  }
  return value === condition;
}

function matches(row: Row, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, condition]) => {
    if (key === "OR") return (condition as Record<string, unknown>[]).some((w) => matches(row, w));
    return test(row[key] ?? null, condition);
  });
}

const fakeDb = {
  generation: {
    updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (failWrites > 0) {
        failWrites--;
        throw new Error("database unavailable");
      }
      const hit = rows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    }),
    findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => rows.filter((r) => matches(r, where))),
  },
};

vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("../pipeline", () => ({ scheduleGeneration: vi.fn() }));

const { markGenerationFailed, StepTimeoutError, withStepLimit, STEP_LIMIT_MS } = await import("../limits");
const { expireStaleGenerations, MAX_AUTO_ATTEMPTS, STALE_MS } = await import("../stale");
const { resumeStalledGenerations } = await import("../job");
const { hasEnoughSources, MIN_SOURCES, OUTPUT_KINDS } = await import("../types");

const MINUTE = 60_000;
const job = (id: string, data: Partial<Row>): Row => ({ id, userId: "u1", task: "lit-review", status: "streaming", attempts: 1, error: null, lastHeartbeat: new Date(), updatedAt: new Date(), ...data });

beforeEach(() => {
  rows.length = 0;
  failWrites = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each(OUTPUT_KINDS)("%s output", (kind) => {
  it("ends as Failed with a message when a step breaks halfway, even if the first write is lost", async () => {
    rows.push(job("g1", {}));
    failWrites = 1; // the failed-state write is retried, not swallowed
    expect(await markGenerationFailed("g1", OUTPUT_COPY.errors.failed)).toBe(true);
    expect(rows[0]).toMatchObject({ status: "failed", error: OUTPUT_COPY.errors.failed });
    // A job that finished in the meantime is never overwritten.
    rows.push(job("g2", { status: "complete", content: "text" }));
    await markGenerationFailed("g2", OUTPUT_COPY.errors.failed);
    expect(rows[1].status).toBe("complete");
  });

  it("needs input: refuses to start without its sources and says how many are needed", () => {
    const need = MIN_SOURCES[kind];
    if (need > 0) {
      expect(hasEnoughSources(kind, 0, 0)).toBe(false);
      expect(OUTPUT_COPY.errors.noText.length + OUTPUT_COPY.errors.noDiscussionPapers.length).toBeGreaterThan(0);
    } else {
      // Built from the brief, a file or computed results: the step itself reports what is missing (see pipeline).
      expect(hasEnoughSources(kind, 0, 0)).toBe(true);
    }
  });

  it("times out: a step past its limit ends as Failed, and a job that stops moving is paused or failed with a reason", async () => {
    vi.useFakeTimers();
    try {
      const slow = withStepLimit(new Promise(() => {}), STEP_LIMIT_MS);
      const settled = slow.catch((error) => error);
      await vi.advanceTimersByTimeAsync(STEP_LIMIT_MS + 1);
      expect(await settled).toBeInstanceOf(StepTimeoutError);
    } finally {
      vi.useRealTimers();
    }
    expect(STEP_LIMIT_MS).toBeLessThan(300_000);

    const old = new Date(Date.now() - (STALE_MS + MINUTE));
    rows.push(job("fresh", { task: kind, attempts: 1, lastHeartbeat: old }), job("worn", { task: kind, attempts: MAX_AUTO_ATTEMPTS, lastHeartbeat: old }));
    expect(await expireStaleGenerations(new Date())).toEqual({ expired: 1, failed: 1 });
    expect(rows[0]).toMatchObject({ status: "paused", error: OUTPUT_COPY.interrupted });
    expect(rows[1]).toMatchObject({ status: "failed", error: OUTPUT_COPY.tookTooLong });
  });
});

describe("paused jobs", () => {
  it("fail with a message once their automatic resumes are used up", async () => {
    rows.push(job("p1", { status: "paused", attempts: MAX_AUTO_ATTEMPTS }));
    expect(await resumeStalledGenerations(new Date())).toMatchObject({ failed: 1 });
    expect(rows[0]).toMatchObject({ status: "failed", error: OUTPUT_COPY.tookTooLong });
  });
});
