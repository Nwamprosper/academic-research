import { describe, expect, it } from "vitest";
import { PLAN_DEFAULTS, SEMESTER_MONTHS } from "../defaults";
import type { PlanLimits } from "../logic";
import { listText, PLAN_ROW_KEYS, planFeatures, planRows, rowsBeyond, semesterSaving } from "../plan-features";

const plans = Object.values(PLAN_DEFAULTS) as unknown as PlanLimits[];
const [free, student, pro] = plans;
const texts = (rows: ReturnType<typeof planRows>, included: boolean) =>
  rows.flatMap((r) => r.items.filter((i) => i.included === included).map((i) => i.text));

describe("planRows", () => {
  it("gives every plan the same rows in the same order", () => {
    for (const plan of plans) expect(planRows(plan, plans).map((r) => r.key)).toEqual(PLAN_ROW_KEYS);
    expect(PLAN_ROW_KEYS).toEqual(["coins", "topics", "documents", "uploads", "storage", "export", "extras"]);
  });

  it("describes Free: weekly coins, previews, one small PDF and a marked PDF; higher work locked", () => {
    const rows = planRows(free, plans);
    const open = texts(rows, true);
    const locked = texts(rows, false);
    expect(open).toEqual(
      expect.arrayContaining([
        "60 coins when you join",
        "15 more every Monday, up to 100",
        "2 research topics",
        "Full projects: preliminary pages and Chapter One",
        "IT (SIWES) reports: preliminary pages and Chapter One",
        "1 PDF file a month, up to 5 MB",
        "50 MB of storage",
        "PDF export with a light Free plan mark",
      ]),
    );
    expect(locked).toEqual(
      expect.arrayContaining([
        "PowerPoint presentations",
        "Masters dissertations and PhD theses",
        "Word (DOCX) export",
        "Citation export (BibTeX and RIS)",
        "Version history (the last 10 versions)",
      ]),
    );
  });

  it("describes Student and Pro from config", () => {
    const s = texts(planRows(student, plans), true);
    expect(s).toEqual(
      expect.arrayContaining([
        "80 coins a day, up to 500 a month",
        "5 research topics",
        "PDF, images and DOCX files, up to 25 MB each",
        "500 MB of storage",
        "PDF export",
        "Word (DOCX) export",
      ]),
    );
    expect(texts(planRows(student, plans), false)).toEqual(
      expect.arrayContaining(["Masters dissertations and PhD theses", "Citation export (BibTeX and RIS)"]),
    );
    const p = planRows(pro, plans);
    expect(texts(p, false)).toEqual([]);
    expect(texts(p, true)).toEqual(expect.arrayContaining(["250 coins a day, up to 2,000 a month", "Unlimited research topics", "3 GB of storage"]));
  });

  it("never mentions priority speed", () => {
    for (const plan of plans) expect(JSON.stringify(planRows(plan, plans)).toLowerCase()).not.toContain("priority");
  });
});

describe("rowsBeyond", () => {
  it("keeps only what Pro adds to Student, row by row", () => {
    const beyond = rowsBeyond(planRows(pro, plans), planRows(student, plans));
    expect(beyond.map((r) => r.key)).toEqual(PLAN_ROW_KEYS);
    const byKey = Object.fromEntries(beyond.map((r) => [r.key, r.items.map((i) => i.text)]));
    expect(byKey.documents).toEqual(["Masters dissertations and PhD theses"]);
    expect(byKey.export).toEqual(["Citation export (BibTeX and RIS)"]);
    expect(byKey.extras).toEqual(["Version history (the last 10 versions)"]);
    expect(planFeatures(pro, plans, student)).not.toContain("PDF export");
  });
});

describe("helpers", () => {
  it("joins lists and works out the semester saving", () => {
    expect(listText(["PDF"])).toBe("PDF");
    expect(listText(["PDF", "images", "DOCX"])).toBe("PDF, images and DOCX");
    expect(semesterSaving(student, SEMESTER_MONTHS)).toBe(20);
    expect(semesterSaving(pro, SEMESTER_MONTHS)).toBe(20);
    expect(semesterSaving(free, SEMESTER_MONTHS)).toBe(0);
  });
});
