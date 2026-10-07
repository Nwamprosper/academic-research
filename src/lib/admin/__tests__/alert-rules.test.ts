import { describe, expect, it } from "vitest";
import { burnSpike, dedupeDecision, errorRateHigh, renewalsRising, spendSeverity, verificationLow, type AlertInput } from "../alert-rules";

const now = new Date("2026-10-07T12:00:00Z");
const warn: AlertInput = { type: "spend", severity: "warning", title: "t", dedupeKey: "spend:daily" };

describe("alert dedupe", () => {
  it("creates once, then refreshes the open row", () => {
    expect(dedupeDecision(null, warn, now)).toBe("create");
    expect(dedupeDecision({ id: "a", status: "open", severity: "warning", snoozedUntil: null }, warn, now)).toBe("refresh");
  });

  it("stays quiet while snoozed, reopens after the snooze or when it becomes critical", () => {
    const snoozed = { id: "a", status: "snoozed", severity: "warning", snoozedUntil: new Date(now.getTime() + 3_600_000) };
    expect(dedupeDecision(snoozed, warn, now)).toBe("quiet");
    expect(dedupeDecision({ ...snoozed, snoozedUntil: new Date(now.getTime() - 1) }, warn, now)).toBe("reopen");
    expect(dedupeDecision(snoozed, { ...warn, severity: "critical" }, now)).toBe("reopen");
  });
});

describe("thresholds", () => {
  it("warns at 80% of a cap and is critical at 100%", () => {
    expect(spendSeverity(null)).toBeNull();
    expect(spendSeverity(79.9)).toBeNull();
    expect(spendSeverity(80)).toBe("warning");
    expect(spendSeverity(100)).toBe("critical");
  });

  it("needs enough volume before error, verification and burn alerts", () => {
    expect(errorRateHigh(3, 5)).toBe(false);
    expect(errorRateHigh(3, 10)).toBe(true);
    expect(verificationLow(2, 10)).toBe(true);
    expect(verificationLow(1, 10)).toBe(false);
    expect(burnSpike(400, 0)).toBe(false);
    expect(burnSpike(600, 7 * 24 * 100)).toBe(true);
    expect(burnSpike(600, 7 * 24 * 300)).toBe(false);
    expect(renewalsRising(3, 1)).toBe(true);
    expect(renewalsRising(3, 3)).toBe(false);
  });
});
