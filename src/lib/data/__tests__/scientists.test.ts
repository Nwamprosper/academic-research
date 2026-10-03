import { describe, expect, it } from "vitest";
import { SCIENTISTS, scientistYear } from "../scientists";

describe("scientists dataset", () => {
  it("has at least 60 unique, complete entries", () => {
    expect(SCIENTISTS.length).toBeGreaterThanOrEqual(60);
    expect(new Set(SCIENTISTS.map((s) => s.name)).size).toBe(SCIENTISTS.length);
    for (const s of SCIENTISTS) {
      expect(s.name.trim()).not.toBe("");
      expect(s.country.trim()).not.toBe("");
      expect(s.discovery.trim().endsWith(".")).toBe(true);
      expect(s.year).toBeLessThanOrEqual(new Date().getFullYear());
      if (s.until) expect(s.until).toBeGreaterThan(s.year);
    }
  });

  it("is in chronological order", () => {
    const years = SCIENTISTS.map((s) => s.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });

  it("includes African scientists and work done in Africa", () => {
    const african = ["Nigeria", "Ghana", "Kenya", "South Africa", "Egypt"];
    for (const country of african) expect(SCIENTISTS.some((s) => s.country.includes(country))).toBe(true);
  });
});

describe("scientistYear", () => {
  it("formats BCE, CE, circa and spans", () => {
    expect(scientistYear({ year: -240, circa: true })).toBe("c. 240 BCE");
    expect(scientistYear({ year: 132 })).toBe("132 CE");
    expect(scientistYear({ year: 1011, until: 1021 })).toBe("1011–1021");
    expect(scientistYear({ year: 1898 })).toBe("1898");
  });
});
