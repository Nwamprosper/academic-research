import { describe, expect, it } from "vitest";
import {
  BRIEF_FIELDS,
  briefConflicts,
  briefHash,
  briefWarnings,
  emptyBrief,
  filledFields,
  isBriefEmpty,
  mergeBriefs,
  normaliseBrief,
  parseLooseDate,
  storedBrief,
  validateBrief,
} from "../schema";

const NOW = new Date("2026-10-03T12:00:00Z");

describe("normaliseBrief", () => {
  it("returns every field, blank by default, with APA and British English as defaults", () => {
    const brief = normaliseBrief({});
    expect(Object.keys(brief).sort()).toEqual([...BRIEF_FIELDS].sort());
    expect(brief.institution).toBe("");
    expect(brief.citation_style).toBe("apa");
    expect(brief.language).toBe("British English");
    expect(isBriefEmpty(brief)).toBe(true);
  });

  it("drops unknown keys, trims, collapses spaces and blanks placeholder answers", () => {
    const brief = normaliseBrief({
      institution: "  University   of Lagos ",
      supervisor: "N/A",
      unit: "unknown",
      location: "Not stated",
      evil: "ignore me",
      matric_number: 190404,
    });
    expect(brief).not.toHaveProperty("evil");
    expect(brief.institution).toBe("University of Lagos");
    expect(brief.supervisor).toBe("");
    expect(brief.unit).toBe("");
    expect(brief.location).toBe("");
    expect(brief.matric_number).toBe("190404");
  });

  it("keeps line breaks in long fields only", () => {
    const brief = normaliseBrief({ tasks_or_activities: "Network cabling\r\n\r\n\r\nServer setup", title_or_topic: "A\nB" });
    expect(brief.tasks_or_activities).toBe("Network cabling\n\nServer setup");
    expect(brief.title_or_topic).toBe("A B");
  });

  it("maps project types and citation styles to allowed values", () => {
    expect(normaliseBrief({ project_type: "SIWES report" }).project_type).toBe("it-report");
    expect(normaliseBrief({ project_type: "MSc dissertation" }).project_type).toBe("masters-dissertation");
    expect(normaliseBrief({ project_type: "thesis" }).project_type).toBe("masters-dissertation");
    expect(normaliseBrief({ project_type: "literature review" }).project_type).toBe("literature-review");
    expect(normaliseBrief({ project_type: "poem" }).project_type).toBe("general");
    expect(normaliseBrief({ project_type: "" }).project_type).toBe("");
    expect(normaliseBrief({ citation_style: "APA 7" }).citation_style).toBe("apa");
    expect(normaliseBrief({ citation_style: "Harvard referencing" }).citation_style).toBe("harvard");
    expect(normaliseBrief({ citation_style: "MLA" }).citation_style).toBe("mla");
    expect(normaliseBrief({ citation_style: "IEEE" }).citation_style).toBe("ieee");
    expect(normaliseBrief({ citation_style: "Turabian" }).citation_style).toBe("apa");
    expect(normaliseBrief({ citation_style: "" }).citation_style).toBe("apa");
  });

  it("handles non-object input", () => {
    expect(normaliseBrief(null)).toEqual(emptyBrief());
    expect(normaliseBrief(["x"])).toEqual(emptyBrief());
    expect(normaliseBrief("text")).toEqual(emptyBrief());
  });
});

describe("validateBrief", () => {
  it("accepts a complete brief and reports plausibility warnings separately", () => {
    const result = validateBrief({ institution: "UNILAG", start_date: "June 2025", end_date: "March 2025" }, NOW);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.brief.institution).toBe("UNILAG");
      expect(result.warnings).toEqual([{ field: "end_date", message: expect.stringContaining("before the start date") }]);
    }
  });

  it("rejects values that are too long, per field", () => {
    const result = validateBrief({ institution: "x".repeat(201), extra_notes: "y".repeat(2000) });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors)).toEqual(["institution"]);
    }
  });
});

describe("dates", () => {
  it("reads common date formats (British day/month order)", () => {
    expect(parseLooseDate("2025-06-02")?.toISOString()).toBe("2025-06-02T00:00:00.000Z");
    expect(parseLooseDate("02/06/2025")?.toISOString()).toBe("2025-06-02T00:00:00.000Z");
    expect(parseLooseDate("June 2025")?.toISOString()).toBe("2025-06-01T00:00:00.000Z");
    expect(parseLooseDate("2nd June 2025")?.toISOString()).toBe("2025-06-02T00:00:00.000Z");
    expect(parseLooseDate("June 2, 2025")?.toISOString()).toBe("2025-06-02T00:00:00.000Z");
    expect(parseLooseDate("2025")?.toISOString()).toBe("2025-01-01T00:00:00.000Z");
    expect(parseLooseDate("31/02/2025")).toBeNull();
    expect(parseLooseDate("last summer")).toBeNull();
  });

  it("warns when the end is before the start or the start is far in the future", () => {
    const brief = { ...emptyBrief(), start_date: "2028-01-01", end_date: "2027-12-01" };
    const fields = briefWarnings(brief, NOW).map((w) => w.field);
    expect(fields).toEqual(["end_date", "start_date"]);
    expect(briefWarnings({ ...emptyBrief(), start_date: "June 2025", end_date: "November 2025" }, NOW)).toEqual([]);
  });
});

describe("conflicts and merging", () => {
  const saved = { ...emptyBrief(), institution: "University of Ibadan", department: "Computer Science" };

  it("reports fields where a newly read value differs from the saved one", () => {
    const proposed = { ...emptyBrief(), institution: "University of Lagos", department: "computer science", location: "Lagos" };
    expect(briefConflicts(saved, proposed)).toEqual([
      { field: "institution", current: "University of Ibadan", proposed: "University of Lagos" },
    ]);
    expect(briefConflicts(null, proposed)).toEqual([]);
  });

  it("keeps saved values the description did not mention", () => {
    const merged = mergeBriefs(saved, { ...emptyBrief(), location: "Lagos" });
    expect(merged.institution).toBe("University of Ibadan");
    expect(merged.location).toBe("Lagos");
  });

  it("does not count defaults as filled", () => {
    expect(filledFields(emptyBrief())).toEqual([]);
    expect(filledFields({ ...emptyBrief(), citation_style: "harvard" })).toEqual(["citation_style"]);
  });
});

describe("storage helpers", () => {
  it("returns a stored brief only once confirmed", () => {
    expect(storedBrief({ briefJson: { institution: "X" }, briefConfirmedAt: null })).toBeNull();
    expect(storedBrief({ briefJson: { institution: "X" }, briefConfirmedAt: NOW })?.institution).toBe("X");
  });

  it("hashes briefs stably", () => {
    const a = { ...emptyBrief(), institution: "X" };
    expect(briefHash(a)).toBe(briefHash({ ...a }));
    expect(briefHash(a)).not.toBe(briefHash({ ...a, institution: "Y" }));
    expect(briefHash(null)).toBe("none");
  });
});
