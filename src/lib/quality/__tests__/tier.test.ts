import { describe, expect, it } from "vitest";
import { WORK_TYPE_MENU, normaliseWorkType } from "@/lib/work-types";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { effectiveTier, suggestTier, tierForWorkType } from "../tier";

describe("tier mapping", () => {
  it("maps postgraduate, research and publication work types to priority", () => {
    for (const type of ["masters-dissertation", "phd-thesis", "research-proposal", "journal-article", "conference-paper", "grant-proposal"]) {
      expect(tierForWorkType(type)).toBe("priority");
    }
  });

  it("maps coursework and everything else to standard", () => {
    for (const type of ["general", "undergraduate-project", "nd-project", "seminar-paper", "term-paper", "literature-review", "it-report", "presentation", "case-study"]) {
      expect(tierForWorkType(type)).toBe("standard");
    }
    expect(tierForWorkType(null)).toBe("standard");
  });

  it("the chosen tier overrides the work type; an unknown value follows the work type", () => {
    expect(effectiveTier({ projectType: "term-paper", qualityTier: "priority" })).toBe("priority");
    expect(effectiveTier({ projectType: "phd-thesis", qualityTier: "standard" })).toBe("standard");
    expect(effectiveTier({ projectType: "phd-thesis", qualityTier: null })).toBe("priority");
    expect(effectiveTier({ projectType: "phd-thesis", qualityTier: "bogus" })).toBe("priority");
  });

  it("suggests a tier from the user's wording, or nothing", () => {
    expect(suggestTier("Journal manuscript on soil carbon")).toBe("priority");
    expect(suggestTier("Coursework essay on trade")).toBe("standard");
    expect(suggestTier("Soil carbon")).toBeNull();
    expect(suggestTier(null)).toBeNull();
  });
});

describe("grant proposal work type", () => {
  it("is offered, labelled and recognised from typed wording (not mistaken for a research proposal)", () => {
    expect(WORK_TYPE_MENU).toContain("grant-proposal");
    expect(WORK_TYPE_COPY.labels["grant-proposal"]).toBe("Grant proposal");
    expect(normaliseWorkType("Grant proposal")).toBe("grant-proposal");
    expect(normaliseWorkType("research proposal")).toBe("research-proposal");
  });

  it("journal article and conference paper already exist", () => {
    expect(WORK_TYPE_MENU).toEqual(expect.arrayContaining(["journal-article", "conference-paper"]));
  });
});
