import { describe, expect, it } from "vitest";
import { emptyBrief, normaliseBrief } from "@/lib/brief/schema";
import { EXPORT_COPY } from "@/lib/copy/export";
import { buildCover, coverDate } from "../cover";

const P = EXPORT_COPY.cover.placeholders;
const project = { topic: "microfinance in Lagos", title: "Microfinance" };
const NOW = new Date("2026-10-03T12:00:00Z");

describe("buildCover", () => {
  it("fills every field from the brief", () => {
    const brief = normaliseBrief({
      title_or_topic: "Access to microfinance among market women in Lagos",
      student_name: "Adaeze Okafor",
      matric_number: "UNILAG/2021/0456",
      programme: "BSc Economics",
      level: "400 level",
      department: "Economics",
      faculty: "Social Sciences",
      institution: "University of Lagos",
      supervisor: "Dr A. Bello",
    });
    const cover = buildCover({ brief, project, kind: "lit-review", now: NOW });
    expect(cover.title).toBe("Access to microfinance among market women in Lagos");
    expect(cover.titlePlaceholder).toBe(false);
    expect(cover.documentType).toBe("Literature review");
    expect(cover.fields.every((f) => !f.placeholder)).toBe(true);
    expect(cover.fields.map((f) => f.value)).toContain("UNILAG/2021/0456");
    expect(cover.date).toBe("3 October 2026");
  });

  it("shows visible bracket placeholders for missing details, never invented values", () => {
    const cover = buildCover({ brief: null, project, kind: "background", now: NOW });
    expect(cover.title).toBe("microfinance in Lagos");
    const values = Object.fromEntries(cover.fields.map((f) => [f.label, f.value]));
    expect(values["Student name"]).toBe(P.student_name);
    expect(values["Matric number"]).toBe("[Matric number]");
    expect(values["Institution"]).toBe("[Name of institution]");
    expect(values["Supervisor"]).toBe("[Supervisor]");
    expect(cover.fields.every((f) => f.placeholder && /^\[.+\]$/.test(f.value))).toBe(true);
  });

  it("uses a title placeholder when neither brief nor project has one", () => {
    const cover = buildCover({ brief: emptyBrief(), project: { topic: " ", title: "" }, kind: "summary", now: NOW });
    expect([cover.title, cover.titlePlaceholder]).toEqual([P.title, true]);
    expect(cover.documentType).toBe("Summary");
  });

  it("adds the training organisation and period for an IT report", () => {
    const brief = normaliseBrief({ training_organization: "Lagos State Water Corporation", start_date: "2 June 2025" });
    const cover = buildCover({ brief, project, kind: "it-report", now: NOW });
    expect(cover.documentType).toBe("IT report");
    const org = cover.fields.find((f) => f.label === "Training organisation")!;
    const period = cover.fields.find((f) => f.label === "Training period")!;
    expect(org).toEqual({ label: "Training organisation", value: "Lagos State Water Corporation", placeholder: false });
    expect(period.value).toBe("2 June 2025 \u2013 [End date]");
    expect(period.placeholder).toBe(true);
    expect(buildCover({ brief, project, kind: "lit-review" }).fields.some((f) => f.label === "Training period")).toBe(false);
  });

  it("carries the question for an answer", () => {
    const cover = buildCover({ brief: null, project, kind: "qa", question: "What limits access to credit?", now: NOW });
    expect([cover.documentType, cover.question]).toEqual(["Answer", "What limits access to credit?"]);
  });

  it("prints the month and year of submission from the details, the current month otherwise", () => {
    const brief = normaliseBrief({ end_date: "June 2027" });
    expect(buildCover({ brief, project, kind: "full-document", now: NOW })).toMatchObject({ monthYear: "June 2027", session: "2026/2027", date: "3 October 2026" });
    expect(buildCover({ brief: null, project, kind: "full-document", now: NOW }).monthYear).toBe("October 2026");
    expect(buildCover({ brief, project, kind: "it-report", now: NOW }).monthYear).toBe("October 2026");
  });

  it("formats the date in British form on Nigerian time", () => {
    expect(coverDate(new Date("2026-12-31T23:30:00Z"))).toBe("1 January 2027");
  });
});
