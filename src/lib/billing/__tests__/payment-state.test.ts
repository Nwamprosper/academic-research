import { describe, expect, it } from "vitest";
import { deletionDate, expiryDate, expiryWarningDue, filesDeletionDue, graceEnd, lapseDue, newReference, retentionNoticeDue } from "../payment-state";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-10-06T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * DAY);

describe("monthly plan lapse", () => {
  it("lapses after grace, or a day after an unrenewed period", () => {
    expect(lapseDue({ planStatus: "grace", planRenewsAt: null, graceUntil: days(-0.01) }, now)).toBe(true);
    expect(lapseDue({ planStatus: "grace", planRenewsAt: null, graceUntil: days(1) }, now)).toBe(false);
    expect(lapseDue({ planStatus: "active", planRenewsAt: days(-1.1), graceUntil: null }, now)).toBe(true);
    expect(lapseDue({ planStatus: "active", planRenewsAt: days(-0.5), graceUntil: null }, now)).toBe(false);
    expect(lapseDue({ planStatus: "active", planRenewsAt: null, graceUntil: null }, now)).toBe(false);
    expect(lapseDue({ planStatus: "lapsed", planRenewsAt: days(-10), graceUntil: null }, now)).toBe(false);
  });

  it("gives 3 days of grace and deletes files 60 days after a lapse, with warnings at 30 and 7 days", () => {
    expect(graceEnd(now).toISOString()).toBe(days(3).toISOString());
    expect(deletionDate(now).toISOString()).toBe(days(60).toISOString());
    expect(retentionNoticeDue(days(-20), null, now)).toBeNull();
    expect(retentionNoticeDue(days(-31), null, now)).toBe(30);
    expect(retentionNoticeDue(days(-31), 30, now)).toBeNull();
    expect(retentionNoticeDue(days(-54), 30, now)).toBe(7);
    expect(retentionNoticeDue(days(-61), 7, now)).toBeNull();
    expect(filesDeletionDue(days(-60), now)).toBe(true);
    expect(filesDeletionDue(days(-59), now)).toBe(false);
  });
});

describe("references and coin expiry", () => {
  it("builds unique references", () => {
    expect(newReference("ord", () => "1234-5678")).toBe("ar_ord_12345678");
    expect(newReference("sub")).toMatch(/^ar_sub_[0-9a-f]{32}$/);
    expect(newReference("ord")).not.toBe(newReference("ord"));
  });

  it("expires coins after 18 months and warns once, 30 days before", () => {
    const lastActive = new Date("2025-04-06T12:00:00Z");
    expect(expiryDate(lastActive, 18).toISOString()).toBe("2026-10-06T12:00:00.000Z");
    const warnDay = new Date(expiryDate(lastActive, 18).getTime() - 29.5 * DAY);
    expect(expiryWarningDue(lastActive, 18, warnDay)).toBe(true);
    expect(expiryWarningDue(lastActive, 18, new Date(warnDay.getTime() + DAY))).toBe(false);
    expect(expiryWarningDue(lastActive, 18, new Date(warnDay.getTime() - DAY))).toBe(false);
  });
});
