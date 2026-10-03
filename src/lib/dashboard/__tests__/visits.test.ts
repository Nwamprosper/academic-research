import { describe, expect, it } from "vitest";
import { applyVisitUpdate, planVisitUpdate, SEEN_THROTTLE_MS, VISIT_GAP_MS, type VisitState } from "../visits";

const MIN = 60 * 1000;
const t0 = new Date("2026-10-03T09:00:00Z");
const at = (minutes: number) => new Date(t0.getTime() + minutes * MIN);

/** Simulates page loads at the given minutes and returns the state after each. */
function visit(start: VisitState, minutes: number[]) {
  const states: VisitState[] = [];
  let state = start;
  for (const m of minutes) {
    state = applyVisitUpdate(state, planVisitUpdate(state, at(m)));
    states.push(state);
  }
  return states;
}

describe("planVisitUpdate", () => {
  it("uses a 10-minute throttle and a 30-minute visit gap", () => {
    expect(SEEN_THROTTLE_MS).toBe(10 * MIN);
    expect(VISIT_GAP_MS).toBe(30 * MIN);
  });

  it("first load ever records lastSeenAt only", () => {
    expect(planVisitUpdate({ lastSeenAt: null, lastVisitAt: null }, t0)).toEqual({ lastSeenAt: t0 });
  });

  it("writes nothing within 10 minutes", () => {
    expect(planVisitUpdate({ lastSeenAt: t0, lastVisitAt: null }, at(9.9))).toBeNull();
  });

  it("moves only lastSeenAt between 10 and 30 minutes (same visit)", () => {
    expect(planVisitUpdate({ lastSeenAt: t0, lastVisitAt: at(-600) }, at(10))).toEqual({ lastSeenAt: at(10) });
    expect(planVisitUpdate({ lastSeenAt: t0, lastVisitAt: at(-600) }, at(29))).toEqual({ lastSeenAt: at(29) });
  });

  it("starts a new visit after 30 minutes and records the previous lastSeenAt as lastVisitAt", () => {
    expect(planVisitUpdate({ lastSeenAt: t0, lastVisitAt: null }, at(30))).toEqual({ lastSeenAt: at(30), lastVisitAt: t0 });
  });
});

describe("lastVisitAt stability", () => {
  it("stays the same throughout a long, active visit", () => {
    const yesterday = at(-24 * 60);
    const states = visit({ lastSeenAt: yesterday, lastVisitAt: null }, [0, 5, 12, 25, 40, 55, 70, 90]);
    expect(states[0].lastVisitAt).toEqual(yesterday);
    for (const state of states) expect(state.lastVisitAt).toEqual(yesterday);
    expect(states.at(-1)!.lastSeenAt).toEqual(at(90));
  });

  it("writes at most once per 10 minutes", () => {
    const loads = [0, 1, 2, 3, 9, 10, 11, 19, 20];
    let state: VisitState = { lastSeenAt: at(-5), lastVisitAt: null };
    let writes = 0;
    for (const m of loads) {
      const update = planVisitUpdate(state, at(m));
      if (update) writes++;
      state = applyVisitUpdate(state, update);
    }
    expect(writes).toBe(2);
  });

  it("first visit has no previous visit until the user comes back", () => {
    const states = visit({ lastSeenAt: null, lastVisitAt: null }, [0, 15, 29]);
    expect(states.every((s) => s.lastVisitAt === null)).toBe(true);
    const [back] = visit(states.at(-1)!, [120]);
    expect(back.lastVisitAt).toEqual(at(29));
  });

  it("applyVisitUpdate keeps the old lastVisitAt when the update has none", () => {
    const state = { lastSeenAt: t0, lastVisitAt: at(-100) };
    expect(applyVisitUpdate(state, { lastSeenAt: at(15) })).toEqual({ lastSeenAt: at(15), lastVisitAt: at(-100) });
    expect(applyVisitUpdate(state, null)).toBe(state);
  });
});
