import { describe, expect, it } from "vitest";
import { parseCitations, renderCitations, validateCitations } from "@/lib/ai/citations";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { buildReferences, toDisplayContent } from "@/lib/generation/render";
import { parseCiteToken, CITE_TOKEN_RE } from "@/lib/generation/types";
import { buildContext } from "@/lib/rag/context";
import { chunk, paper } from "@/lib/rag/__tests__/fixtures";
import { fileSourceKey } from "@/lib/rag/types";

const ctx = buildContext({
  papers: [paper({ id: "a", authors: [{ name: "Jane Smith" }], year: 2021, title: "Phonics and reading" })],
  files: [
    { id: "f1", name: "Fieldwork notes.docx", kind: "docx" },
    { id: "f2", name: "Survey results.pdf", kind: "pdf" },
    { id: "f3", name: "Unused.txt", kind: "txt" },
  ],
  chunks: [
    chunk({ paperId: "a", index: 3, page: 4, pageEnd: 4 }),
    chunk({ paperId: fileSourceKey("f1"), index: 0, page: null, pageEnd: null, source: "upload", section: null }),
    chunk({ paperId: fileSourceKey("f2"), index: 3, page: 1, pageEnd: 2, source: "upload" }),
  ],
  maxTokens: 10_000,
});

describe("uploaded files as sources", () => {
  it("numbers files F1..Fn and labels their chunks with F markers", () => {
    expect(ctx.files.map((f) => [f.id, f.file.id, f.chunkCount])).toEqual([
      ["F1", "f1", 1],
      ["F2", "f2", 1],
      ["F3", "f3", 0],
    ]);
    expect(ctx.sources.map((s) => s.label)).toEqual(["[P1:c3 p.4]", "[F1:c0]", "[F2:c3 p.1]"]);
    expect(ctx.sources[2]).toMatchObject({ prefix: "F", fileId: "f2", paperId: "file:f2", page: 1 });
    expect(ctx.text).toContain('<file id="F2"');
    expect(ctx.text).toContain("File name: Survey results.pdf");
    expect(ctx.text).toContain("unpublished document");
    expect(ctx.text).not.toContain('<file id="F3"');
  });

  it("parses and validates F markers alongside paper markers", () => {
    expect(parseCitations("Text [F2:c3 p.1; P1:c3 p.4].")[0].refs.map((r) => [r.prefix, r.paperNumber, r.chunkIndex, r.page])).toEqual([
      ["F", 2, 3, 1],
      ["P", 1, 3, 4],
    ]);
    const report = validateCitations("Teachers reported gains [F2:c3 p.1]. Notes agree [F1:c0]. Phonics helps [P1:c3 p.4].", ctx);
    expect(report.invalidRefs).toBe(0);
    expect(report.citedFileIds.sort()).toEqual(["f1", "f2"]);
    expect(report.citedPaperIds).toEqual(["a"]);
  });

  it("rejects unknown files, unknown chunks and wrong pages", () => {
    const report = validateCitations("A [F9:c0]. B [F2:c8]. C [F2:c3 p.7]. D [F3].", ctx, { repairPages: false });
    expect(report.markers.map((m) => m.refs[0].reason)).toEqual(["unknown_paper", "unknown_chunk", "page_mismatch", "no_source_text"]);
    expect(validateCitations("C [F2:c3 p.7].", ctx).markers[0].refs[0]).toMatchObject({ status: "repaired", resolvedPage: 1 });
    expect(report.citedFileIds).toEqual([]);
  });

  it("renders file citations with the file name, never as author-year", () => {
    const { text } = renderCitations("Teachers reported gains [F2:c3 p.1].", ctx);
    expect(text).toBe("Teachers reported gains (Survey results.pdf).");
  });

  it("stores cite tokens and lists uploads as unpublished documents in Sources", () => {
    const raw = "Teachers reported gains [F2:c3 p.1].";
    const report = validateCitations(raw, ctx);
    const display = toDisplayContent(raw, report);
    const token = parseCiteToken([...display.matchAll(CITE_TOKEN_RE)][0][1]);
    expect(token.refs).toEqual([{ paperId: "file:f2", page: 1 }]);

    const refs = buildReferences(ctx.papers, report.citedPaperIds, ctx.files, report.citedFileIds);
    const uploads = refs.filter((r) => r.basis === "upload");
    expect(uploads.map((r) => [r.paperId, r.text, r.cited])).toEqual([
      ["file:f1", UPLOADS_COPY.unpublishedDocument("Fieldwork notes.docx"), false],
      ["file:f2", "Unpublished document: Survey results.pdf", true],
      ["file:f3", "Unpublished document: Unused.txt", false],
    ]);
    expect(uploads.every((r) => r.doi === null && r.url === null)).toBe(true);
  });
});
