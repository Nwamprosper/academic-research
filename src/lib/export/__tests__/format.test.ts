import { describe, expect, it } from "vitest";
import { chapterOpener, resolveFormat, STANDARD_FORMAT } from "../format";

describe("resolveFormat", () => {
  it("uses the standard layout when the user gave no format", () => {
    const format = resolveFormat("lit-review", "");
    expect(format).toMatchObject({ page: "Letter", font: "times", sizePt: 12, lineHeight: 2, titlePage: true, custom: false });
    expect(format.margins).toEqual({ top: 1, right: 1, bottom: 1, left: 1.25 });
    expect(Object.values(format.front).every(Boolean)).toBe(true);
  });

  it("applies only what the user's format states", () => {
    const format = resolveFormat("background", "A4 paper, Arial 11pt, 1.5 line spacing, 2.54 cm margins, no dedication, without abstract");
    expect(format).toMatchObject({ page: "A4", font: "arial", sizePt: 11, lineHeight: 1.5, custom: true });
    expect(format.margins).toEqual({ top: 1, right: 1, bottom: 1, left: 1 });
    expect(format.front.dedication).toBe(false);
    expect(format.front.abstract).toBe(false);
    expect(format.front.certification).toBe(true);
  });

  it("reads single spacing, one-side margins and no preliminary pages", () => {
    const format = resolveFormat("it-report", "Single spacing. Left margin 1.5 inches. No preliminary pages.");
    expect(format.lineHeight).toBe(1.15);
    expect(format.margins.left).toBe(1.5);
    expect(format.margins.top).toBe(STANDARD_FORMAT.margins.top);
    expect(Object.values(format.front).some(Boolean)).toBe(false);
    expect(format.titlePage).toBe(true);
  });

  it("lets one document's instructions override the project format", () => {
    const format = resolveFormat("lit-review", "A4, double spacing", "Use 1.5 spacing for this one");
    expect([format.page, format.lineHeight]).toEqual(["A4", 1.5]);
    expect(resolveFormat("lit-review", "A4", "Focus on rural lenders").lineHeight).toBe(2);
  });

  it("gives a summary a title page only and an answer no title page", () => {
    const summary = resolveFormat("summary");
    expect(summary.titlePage).toBe(true);
    expect(Object.values(summary.front).some(Boolean)).toBe(false);
    const qa = resolveFormat("qa", "include a title page and a table of contents");
    expect(qa.titlePage).toBe(false);
    expect(Object.values(qa.front).some(Boolean)).toBe(false);
  });
});

describe("chapterOpener", () => {
  it("spells the chapter number and keeps the title", () => {
    expect(chapterOpener("Chapter 1: Introduction")).toEqual({ number: 1, label: "Chapter One", title: "Introduction" });
    expect(chapterOpener("Chapter 5")).toEqual({ number: 5, label: "Chapter Five", title: "" });
    expect(chapterOpener("Introduction")).toBeNull();
  });
});
