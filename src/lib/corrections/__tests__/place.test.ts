import { describe, expect, it } from "vitest";
import { matchText } from "../match";
import { outlineUnits } from "../outline";
import { buildPageMap } from "../page-map";
import { parsePhotoReading } from "../photo";
import { placeItems, sectionInstruction } from "../place";
import { cleanItems, MAX_CORRECTION_ITEMS } from "../types";

const DOC = [
  "## Chapter 1: Introduction",
  "### Background",
  "Renewable energy adoption in rural Kenya has grown quickly since 2015, driven by falling solar panel prices [[P1:c3]].",
  "### Aims",
  "This study examines how households decide between grid connection and off-grid solar systems.",
  "## Chapter 2: Literature Review",
  "### Earlier studies",
  "Earlier work focused on urban households and ignored the role of mobile payment schemes in rural areas.",
  "## References",
  "Smith.",
].join("\n\n");

const units = outlineUnits(DOC);
const own = outlineUnits(DOC, { ownChapters: ["chapter-2"] });

describe("matchText", () => {
  it("finds the section a pasted sentence comes from, ignoring labels and case", () => {
    expect(matchText(units, "how households decide between GRID connection and off-grid solar")[0].id).toBe("p1.2");
    expect(matchText(units, "falling solar panel prices [P1:c3 p.4]")[0].id).toBe("p1.1");
  });

  it("returns nothing for short or unrelated text", () => {
    expect(matchText(units, "solar")).toEqual([]);
    expect(matchText(units, "the weather in Lisbon was pleasant all week long")).toEqual([]);
  });

  it("returns two sections when the text runs across both", () => {
    const text = "driven by falling solar panel prices. Aims. This study examines how households decide between grid connection";
    expect(matchText(units, text).map((m) => m.id).sort()).toEqual(["p1.1", "p1.2"]);
  });

  it("never returns a locked section", () => {
    expect(matchText(own, "earlier work focused on urban households and ignored mobile payment")).toEqual([]);
  });
});

describe("placeItems", () => {
  it("places corrections by text, section and page, in document order", () => {
    const pages = ["Background\nRenewable energy adoption\n1", "Aims\nThis study\nEarlier studies\nEarlier work\nReferences\n2"];
    const map = buildPageMap(pages, 0, units, DOC);
    const placed = placeItems(
      [
        { by: "section", sectionIds: ["p2.1"], change: "Add 2023 sources" },
        { by: "text", text: "how households decide between grid connection and off-grid", change: "Clarify" },
        { by: "page", page: 1, change: "Shorten" },
      ],
      units,
      map,
      DOC,
    );
    expect(placed.sections).toEqual([
      { id: "p1.1", label: "Chapter 1, section 1.1: Background", items: [2] },
      { id: "p1.2", label: "Chapter 1, section 1.2: Aims", items: [1] },
      { id: "p2.1", label: "Chapter 2, section 2.1: Earlier studies", items: [0] },
    ]);
    expect(placed.unplaced).toEqual([]);
    expect(placed.staleMap).toBe(false);
  });

  it("explains corrections it cannot place", () => {
    const placed = placeItems(
      [
        { by: "page", page: 3, change: "x" },
        { by: "text", text: "a sentence that does not appear in this document anywhere", change: "x" },
        { by: "text", text: "earlier work focused on urban households and ignored mobile payment", change: "x" },
        { by: "section", sectionIds: ["p9.9"], change: "x" },
      ],
      own,
      null,
      DOC,
    );
    expect(placed.sections).toEqual([]);
    expect(placed.unplaced.map((u) => u.reason)).toEqual(["no-page-map", "no-match", "locked", "empty"]);
  });

  it("flags page numbers from an export made before the document changed", () => {
    const map = buildPageMap(["Background\n1"], 0, units, "older text");
    expect(placeItems([{ by: "page", page: 1, change: "x" }], units, map, DOC).staleMap).toBe(true);
  });
});

describe("sectionInstruction", () => {
  it("lists each correction with its passage and notes and keeps the heading", () => {
    const text = sectionInstruction({ kind: "section" }, [
      { by: "photo", text: "falling solar panel prices", notes: ["cite a 2022 source"], change: "Update the figures" },
      { by: "page", page: 4, change: "" },
    ]);
    expect(text).toContain("1. What should change: Update the figures");
    expect(text).toContain('Marked passage: "falling solar panel prices"');
    expect(text).toContain('handwritten notes: "cite a 2022 source"');
    expect(text).toContain("printed page 4");
    expect(text).toContain("keeping its heading exactly");
  });

  it("asks for no heading on an opening", () => {
    expect(sectionInstruction({ kind: "intro" }, [{ by: "section", change: "x" }])).toContain("with no heading");
  });
});

describe("parsePhotoReading", () => {
  it("splits printed text from handwritten notes", () => {
    expect(parsePhotoReading("PRINTED:\nLine one.\nLine two.\nNOTES:\n- \"expand\" (on: \"Line one\")\n- ?\n")).toEqual({
      printed: "Line one.\nLine two.",
      notes: ['"expand" (on: "Line one")', "?"],
    });
  });

  it("handles a page without notes and an unreadable photo", () => {
    expect(parsePhotoReading("PRINTED:\nText.\nNOTES:\n- none")).toEqual({ printed: "Text.", notes: [] });
    expect(parsePhotoReading("No readable content.")).toBeNull();
    expect(parsePhotoReading("Something else entirely")).toBeNull();
  });
});

describe("cleanItems", () => {
  it("keeps valid corrections and trims them", () => {
    expect(cleanItems([{ by: "page", page: 3, change: "  Shorten  " }])).toEqual([{ by: "page", page: 3, change: "Shorten" }]);
    expect(cleanItems([{ by: "section", sectionIds: ["p1.2", "p1.2", "bad id"], change: "x" }])).toEqual([{ by: "section", sectionIds: ["p1.2"], change: "x" }]);
  });

  it("allows a photo with notes but no typed change", () => {
    expect(cleanItems([{ by: "photo", text: "t", notes: ["fix"], change: "" }])).toEqual([{ by: "photo", text: "t", notes: ["fix"], change: "" }]);
  });

  it("rejects malformed or oversized lists", () => {
    expect(cleanItems([])).toBeNull();
    expect(cleanItems([{ by: "fax", change: "x" }])).toBeNull();
    expect(cleanItems([{ by: "text", text: "t", change: "" }])).toBeNull();
    expect(cleanItems([{ by: "text", change: "x".repeat(2_001) }])).toBeNull();
    expect(cleanItems(Array.from({ length: MAX_CORRECTION_ITEMS + 1 }, () => ({ by: "text", text: "t", change: "x" })))).toBeNull();
  });
});
