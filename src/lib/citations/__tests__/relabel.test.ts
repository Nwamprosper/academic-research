import { describe, expect, it } from "vitest";
import { parseCitations } from "@/lib/ai/citations";
import { referenceList, type PrintReference } from "@/lib/export/references";
import { citeText, toPlainText } from "@/lib/generation/plain";
import { formatCiteToken, parseCiteToken, type StoredReference } from "@/lib/generation/types";
import { relabelReferences } from "../relabel";
import { UNIZIK_SPEC } from "../render";

const paper = (id: string, title: string, names: string[], year: number) => ({
  id,
  title,
  authors: names.map((name) => ({ name })),
  year,
  venue: "Journal of Early Literacy",
  doi: null,
  landingUrl: null,
});
const entry = (paperId: string, cited = true): StoredReference => ({ paperId, inText: "x", text: "x", title: paperId, doi: null, url: null, basis: "pdf", cited });

describe("relabelReferences", () => {
  const papers = new Map([
    ["p1", paper("p1", "Beta study of reading", ["Ada Eze"], 2021)],
    ["p2", paper("p2", "Alpha study of spelling", ["Ada Eze"], 2021)],
    ["p3", paper("p3", "Unrelated work", ["Tunde Bello"], 2020)],
    ["p4", paper("p4", "Never cited", ["Ada Eze"], 2021)],
  ]);

  it("suffixes a clash found across chapters, once, in list order, counting cited sources only", () => {
    const out = relabelReferences([entry("p1"), entry("p2"), entry("p3"), entry("p4", false)], papers);
    const by = Object.fromEntries(out.map((e) => [e.paperId, e.inText]));
    expect(by).toMatchObject({ p2: "Eze, 2021a", p1: "Eze, 2021b", p3: "Bello, 2020" });
    expect(out.find((e) => e.paperId === "p2")!.text).toContain("(2021a)");
  });

  it("uses the Unizik spec when asked and leaves files alone", () => {
    const three = new Map([["p5", paper("p5", "A", ["Chidi Odibo", "Ada Eze", "Tunde Bello"], 2023)]]);
    const out = relabelReferences([entry("p5"), entry("file:f1")], three, UNIZIK_SPEC);
    expect(out[0].inText).toBe("Odibo *et al.*, 2023");
    expect(out[1].inText).toBe("x");
  });
});

describe("narrative citations and corporate mentions", () => {
  const refs = new Map<string, StoredReference>([
    ["a", { ...entry("a"), inText: "Odibo and Eze, 2023" }],
    ["b", { ...entry("b"), inText: "World Health Organization (WHO), 2004", inTextLater: "WHO, 2004" }],
  ]);

  it("reads |n in a marker and carries it through the token", () => {
    const marker = parseCitations("It was shown [P1:c2 p.3|n].")[0];
    expect(marker.refs[0]).toMatchObject({ paperNumber: 1, chunkIndex: 2, page: 3, narrative: true });
    expect(parseCitations("[P1:c2]")[0].refs[0].narrative).toBe(false);
    const token = { refs: [{ paperId: "a", page: null }], invalid: 0, narrative: true };
    expect(parseCiteToken(formatCiteToken(token).slice(7, -2))).toEqual(token);
  });

  it("renders parenthetical and narrative forms", () => {
    expect(citeText({ refs: [{ paperId: "a", page: null }], invalid: 0 }, refs)).toBe("(Odibo and Eze, 2023)");
    expect(citeText({ refs: [{ paperId: "a", page: null }], invalid: 0, narrative: true }, refs)).toBe("Odibo and Eze (2023)");
  });

  it("names a corporate author in full once, then abbreviates", () => {
    const seen = new Set<string>();
    const token = { refs: [{ paperId: "b", page: null }], invalid: 0 };
    expect(citeText(token, refs, seen)).toBe("(World Health Organization (WHO), 2004)");
    expect(citeText(token, refs, seen)).toBe("(WHO, 2004)");
  });

  it("drops italic marks in plain text", () => {
    const r = new Map([["a", { ...entry("a"), inText: "Odibo *et al.*, 2023" }]]);
    expect(toPlainText("As shown [[cite:a@-]].", [...r.values()], "References")).toContain("(Odibo et al., 2023)");
  });
});

describe("reference list safety net", () => {
  it("lists an entry once when two print identically", () => {
    const parts = { lead: "Eze, A. (2021) Same work.", venue: null, tail: "" };
    const refs: PrintReference[] = [
      { key: "p1", inText: "Eze, 2021", parts, basis: "pdf", cited: true },
      { key: "p2", inText: "Eze, 2021", parts, basis: "pdf", cited: true },
      { key: "p3", inText: "Bello, 2020", parts: { lead: "Bello, T. (2020) Other.", venue: null, tail: "" }, basis: "pdf", cited: false },
    ];
    expect(referenceList(refs).map((r) => r.key)).toEqual(["p1"]);
  });
});
