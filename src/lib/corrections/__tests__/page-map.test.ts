import { describe, expect, it } from "vitest";
import { outlineUnits } from "../outline";
import { buildPageMap, mapIsStale, readPageMap, unitsOnPage } from "../page-map";

const DOC = [
  "## Chapter 1: Introduction",
  "Opening.",
  "### Background",
  "Background text.",
  "### Aims",
  "Aims text.",
  "## Chapter 2: Method",
  "### Design",
  "Design text.",
  "### Sample",
  "Sample text.",
  "## References",
  "Smith.",
].join("\n\n");

const units = outlineUnits(DOC);

const PAGES = [
  "Title page\nMy project",
  "Contents\n1 Introduction 1",
  "CHAPTER ONE\nINTRODUCTION\nOpening.\n1.1 Background\nBackground text\n1",
  "more background text\n1.2 Aims\nAims text\n2",
  "CHAPTER TWO\nMETHOD\n2.1 Design\nDesign text\n3",
  "2.2 Sample\nSample text\nReferences\nSmith\n4",
];

describe("buildPageMap", () => {
  const map = buildPageMap(PAGES, 2, units, DOC, new Date("2026-10-05T12:00:00Z"));

  it("lists the sections on each printed body page, skipping the preliminary pages", () => {
    expect(map.pages).toEqual([["p1.0", "p1.1"], ["p1.1", "p1.2"], ["p2.1"], ["p2.2"]]);
  });

  it("finds sections by their own title whatever the numbering", () => {
    expect(unitsOnPage(map, 2, units)).toEqual(["p1.1", "p1.2"]);
    expect(unitsOnPage(map, 9, units)).toBeNull();
  });

  it("drops sections renamed since the export", () => {
    const renamed = units.map((u) => (u.id === "p1.2" ? { ...u, title: "Objectives" } : u));
    expect(unitsOnPage(map, 2, renamed)).toEqual(["p1.1"]);
  });

  it("knows when the document changed after the export", () => {
    expect(mapIsStale(map, DOC)).toBe(false);
    expect(mapIsStale(map, `${DOC} changed`)).toBe(true);
  });

  it("reads only maps it understands", () => {
    expect(readPageMap(JSON.parse(JSON.stringify(map)))).toEqual(map);
    expect(readPageMap(null)).toBeNull();
    expect(readPageMap({ v: 2, pages: [] })).toBeNull();
  });

  it("does not stop at a body line that only mentions references", () => {
    const pages = ["1.1 Background\nSee the references below for details\n1", "1.2 Aims\nAims text\nReferences\n2"];
    const small = outlineUnits("## Chapter 1: Introduction\n\n### Background\n\nText.\n\n### Aims\n\nMore.\n\n## References\n\nX.");
    expect(buildPageMap(pages, 0, small, "x").pages).toEqual([["p1.1"], ["p1.2"]]);
  });
});
