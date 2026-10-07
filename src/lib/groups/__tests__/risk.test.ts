import { describe, expect, it } from "vitest";
import { groupRisk, type RiskSeat } from "../risk";

const rules = { groupRiskMedium: 3, groupRiskHigh: 6, groupSharedDeviceHold: 3 };
const old = new Date("2026-01-01T00:00:00Z");
const t0 = new Date("2026-10-01T10:00:00Z").getTime();

function seat(id: string, over: Partial<RiskSeat> = {}, minutes = 0): RiskSeat {
  return { id, deviceId: `d-${id}`, ipHash: `n-${id}`, payerFingerprint: `c-${id}`, paidAt: new Date(t0 + minutes * 60_000), userCreatedAt: old, ...over };
}

describe("groupRisk", () => {
  it("scores an ordinary group low", () => {
    const r = groupRisk([seat("a", {}, 0), seat("b", {}, 300), seat("c", {}, 900)], rules);
    expect(r).toEqual({ score: 0, level: "low", reasons: [], hold: false });
  });

  it("watches two seats on one device but does not hold them", () => {
    const r = groupRisk([seat("a", { deviceId: "x" }, 0), seat("b", { deviceId: "x" }, 60), seat("c", {}, 900)], rules);
    expect(r.level).toBe("medium");
    expect(r.hold).toBe(false);
  });

  it("holds three seats on one device, and any shared card", () => {
    expect(groupRisk([seat("a", { deviceId: "x" }), seat("b", { deviceId: "x" }, 60), seat("c", { deviceId: "x" }, 120)], rules).hold).toBe(true);
    const card = groupRisk([seat("a", { payerFingerprint: "k" }), seat("b", { payerFingerprint: "k" }, 60)], rules);
    expect(card.reasons).toContain("shared_card");
    expect(card.hold).toBe(true);
  });

  it("adds new accounts and a fast fill, ignoring unpaid seats", () => {
    const fresh = new Date(t0 - 60 * 60_000);
    const r = groupRisk([seat("a", { userCreatedAt: fresh }, 0), seat("b", { userCreatedAt: fresh }, 2), seat("c", {}, 5), seat("d", { paidAt: null, deviceId: "d-a" })], rules);
    expect(r.reasons.sort()).toEqual(["fast_fill", "new_accounts"]);
    expect(r.score).toBe(4);
  });
});
