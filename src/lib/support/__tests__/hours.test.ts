import { describe, expect, it } from "vitest";
import { parseFeedbackValue, SUPPORT_HOURS_DEFAULTS } from "@/lib/feedback/config-schema";
import { daysLabel, hoursLabel, lagosClock, supportOnline } from "../hours";

const at = (iso: string) => new Date(iso);

describe("chat hours in Lagos time", () => {
  it("opens at 9:00 and closes at 21:00 Lagos time (UTC+1)", () => {
    expect(supportOnline(SUPPORT_HOURS_DEFAULTS, at("2026-10-09T07:59:00Z"))).toBe(false);
    expect(supportOnline(SUPPORT_HOURS_DEFAULTS, at("2026-10-09T08:00:00Z"))).toBe(true);
    expect(supportOnline(SUPPORT_HOURS_DEFAULTS, at("2026-10-09T19:59:00Z"))).toBe(true);
    expect(supportOnline(SUPPORT_HOURS_DEFAULTS, at("2026-10-09T20:00:00Z"))).toBe(false);
  });

  it("uses the Lagos day across midnight UTC", () => {
    // Saturday 23:30 UTC is Sunday 00:30 in Lagos.
    expect(lagosClock(at("2026-10-10T23:30:00Z"))).toEqual({ day: 0, hour: 0 });
    const weekdays = { days: [1, 2, 3, 4, 5], openHour: 0, closeHour: 24 };
    expect(supportOnline(weekdays, at("2026-10-10T23:30:00Z"))).toBe(false);
    expect(supportOnline(weekdays, at("2026-10-11T23:30:00Z"))).toBe(true);
  });

  it("labels the hours for people", () => {
    expect(hoursLabel(SUPPORT_HOURS_DEFAULTS)).toBe("Every day, 9:00 to 21:00 (Lagos time)");
    expect(daysLabel([1, 2, 3, 4, 5])).toBe("Monday to Friday");
    expect(daysLabel([1, 3, 5])).toBe("Monday, Wednesday and Friday");
    expect(daysLabel([6])).toBe("Saturday");
  });

  it("checks the admin setting: days 0 to 6, closing after opening", () => {
    expect(parseFeedbackValue("supportHours", { days: [3, 1, 1], openHour: 8, closeHour: 18 })).toEqual({ days: [1, 3], openHour: 8, closeHour: 18 });
    expect(parseFeedbackValue("supportHours", { days: [], openHour: 9, closeHour: 21 })).toBeNull();
    expect(parseFeedbackValue("supportHours", { days: [7], openHour: 9, closeHour: 21 })).toBeNull();
    expect(parseFeedbackValue("supportHours", { days: [1], openHour: 21, closeHour: 9 })).toBeNull();
  });
});
