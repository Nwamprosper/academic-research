import { describe, expect, it } from "vitest";
import { validateCitations } from "@/lib/ai/citations";
import { toDisplayContent } from "@/lib/generation/render";
import { buildContext } from "@/lib/rag/context";
import { chunk, paper } from "@/lib/rag/__tests__/fixtures";
import { assignedTo, assignSources, sourceCountNote } from "../coverage";
import { generationNotes } from "../notes";

describe("assignSources", () => {
  const units = [
    { id: "ch2:0", focus: "Types and classification of reading interventions" },
    { id: "ch3:0", focus: "Factors affecting reading outcomes: teacher training, class size" },
    { id: "ch4:0", focus: "Challenges and future prospects" },
  ];
  const sources = [
    { key: "a", title: "A classification of reading intervention types" },
    { key: "b", title: "Teacher training and class size as factors in reading outcomes" },
    { key: "c", title: "Notes on a distant topic" },
    { key: "d", title: "Another unrelated note" },
  ];

  it("gives every source to exactly one unit, by heading match", () => {
    const out = assignSources(units, sources);
    expect(out.get("a")).toBe("ch2:0");
    expect(out.get("b")).toBe("ch3:0");
    expect([...out.keys()].sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("spreads sources that match nothing instead of leaving them out", () => {
    const out = assignSources(units, sources);
    expect(out.get("c")).not.toBe(out.get("d"));
  });

  it("is deterministic and lists a unit's sources in library order", () => {
    const first = assignSources(units, sources);
    expect(assignSources(units, sources)).toEqual(first);
    expect(assignedTo(first, "ch2:0", sources)).toContain("a");
  });

  it("returns nothing when there are no units", () => {
    expect(assignSources([], sources).size).toBe(0);
  });
});

describe("source count and notes", () => {
  it("defaults to one source per body page and never pads", () => {
    expect(sourceCountNote(30, 9000)).toBeNull();
    expect(sourceCountNote(10, 9000)).toMatch(/10 sources are cited.*about 30/);
  });

  it("uses the profile's target when given", () => {
    expect(sourceCountNote(25, 9000, [30, 40])).toMatch(/about 30/);
    expect(sourceCountNote(31, 9000, [30, 40])).toBeNull();
  });

  it("gathers segment notes once and adds the count note", () => {
    const notes = generationNotes([{ notes: ["A", "B"] }, { notes: ["B"] }, null, { quality: {} }], { cited: 2, bodyWords: 3000 });
    expect(notes.slice(0, 2)).toEqual(["A", "B"]);
    expect(notes[2]).toMatch(/2 sources are cited/);
  });
});

describe("invalid markers never reach the document", () => {
  const papers = [paper({ id: "a", title: "Reading gains" })];
  const ctx = buildContext({ papers, chunks: [chunk({ paperId: "a", index: 1, page: 2 })], maxTokens: 4000 });

  it("keeps a verified marker and removes an unverified one entirely", () => {
    const text = "Gains were large [P1:c1 p.2]. Another claim [P9:c3 p.1]. A third [P1:c1; P9:c3].";
    const report = validateCitations(text, ctx);
    const flagged = toDisplayContent(text, report);
    expect(flagged).toContain("!1");
    const clean = toDisplayContent(text, report, { dropInvalid: true });
    expect(clean).not.toContain("!");
    expect(clean).not.toContain("P9");
    expect(clean).toContain("Another claim.");
    expect(clean.match(/\[\[cite:/g)).toHaveLength(2);
  });
});
