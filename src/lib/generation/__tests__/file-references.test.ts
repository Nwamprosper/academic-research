import { describe, expect, it } from "vitest";
import type { ContextFile } from "@/lib/rag/context";
import { buildPrintReferences, referenceList } from "@/lib/export/references";
import { buildReferences } from "../render";
import { parseCiteMeta } from "@/lib/uploads/cite-meta";

const file = (n: number, name: string, cite: unknown): ContextFile => ({ number: n, id: `F${n}`, chunkCount: 3, file: { id: `f${n}`, name, kind: "pdf", cite: parseCiteMeta(cite) } });

describe("references for uploaded files", () => {
  const files = [
    file(1, "PDF 1.pdf", { title: "Teacher Shortages in Rural Schools", authors: ["Okafor, Ngozi", "Musa, Ibrahim"], year: 2021, source: "Journal of Rural Education", doi: "10.1234/jre.45", origin: "registry" }),
    file(2, "PDF 2.pdf", null),
  ];
  const entries = buildReferences([], [], files, ["f1", "f2"]);

  it("cites a file with known details like a paper, in author-year form", () => {
    const known = entries.find((e) => e.paperId === "file:f1")!;
    expect(known.inText).toBe("Okafor and Musa, 2021");
    expect(known.text).toContain("Okafor, N.");
    expect(known.text).toContain("Teacher Shortages in Rural Schools");
    expect(known.text).toContain("https://doi.org/10.1234/jre.45");
  });

  it("cites a file without details as an unpublished document under its title, never 'PDF 2'", () => {
    const unknown = entries.find((e) => e.paperId === "file:f2")!;
    expect(unknown.text).toBe("Unpublished document: PDF 2");
    expect(unknown.cite).toBeUndefined();
  });

  it("prints the known file in APA like any paper and lists it with the papers", () => {
    const printed = buildPrintReferences(entries, new Map(), "apa");
    const known = printed.find((p) => p.key === "file:f1")!;
    expect(known.inText).toContain("&");
    expect(known.parts.lead).toContain("Okafor, N.");
    expect(referenceList(printed).map((p) => p.key)).toEqual(["file:f1", "file:f2"]);
  });
});
