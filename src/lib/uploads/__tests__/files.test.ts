import { beforeAll, describe, expect, it } from "vitest";
import { chunkDerived, joinPages, plainOf, previewOf, PREVIEW_CHARS, splitPages } from "../derived";
import { cellText, extractDocx, extractPlainText, extractPptx, extractXlsx, ExtractionError, slideText } from "../extract";
import {
  acceptAttribute,
  allowedContentTypes,
  canonicalMime,
  derivedPath,
  displayName,
  kindFromName,
  sanitiseName,
  uploadPath,
} from "../kinds";
import { decodeText, imageType, isPdf, matchesKind, officeKind } from "../magic";
import { JPEG_HEADER, makeDocx, makePptx, makeXlsx, PDF_HEADER, PNG_HEADER, WEBP_HEADER } from "./office-fixtures";

const text = (s: string) => new TextEncoder().encode(s);

// The first exceljs/mammoth import is slow on a cold, busy worker and would eat a test's 5 s budget.
beforeAll(async () => {
  await Promise.all([import("exceljs"), import("mammoth"), import("jszip")]);
}, 60_000);

describe("sanitiseName", () => {
  it("keeps safe ASCII names and the extension", () => {
    expect(sanitiseName("Chapter_2-final.v3.pdf")).toBe("Chapter_2-final.v3.pdf");
  });

  it("removes accents, spaces, path parts and unsafe characters", () => {
    expect(sanitiseName("Résumé de l'étude (2024).docx")).toBe("Resume-de-l-etude-2024.docx");
    expect(sanitiseName("..\\..\\etc/passwd")).toBe("passwd");
    expect(sanitiseName("C:\\Users\\Ada\\notes .txt")).toBe("notes.txt");
    expect(sanitiseName("<script>alert(1)</script>.md")).toBe("script.md");
  });

  it("falls back to 'file' when nothing safe is left", () => {
    expect(sanitiseName("论文.pdf")).toBe("file.pdf");
    expect(sanitiseName("....")).toBe("file");
  });

  it("caps the name at 80 characters, extension included", () => {
    const safe = sanitiseName(`${"a".repeat(200)}.xlsx`);
    expect(safe).toHaveLength(80);
    expect(safe.endsWith(".xlsx")).toBe(true);
  });

  it("builds storage paths from ids and the safe name only", () => {
    expect(uploadPath("u1", "p1", "f1", sanitiseName("My file.pdf"))).toBe("uploads/u1/p1/f1-My-file.pdf");
    expect(derivedPath("u1", "p1", "f1")).toBe("derived/u1/p1/f1.txt");
  });

  it("keeps a readable display name without control characters", () => {
    expect(displayName("  Report\u0000 2024\n.pdf ")).toBe("Report 2024.pdf");
    expect(displayName("folder/sub/Notes.md")).toBe("Notes.md");
  });
});

describe("kindFromName", () => {
  it("decides by extension and accepts empty or generic declared types", () => {
    expect(kindFromName("a.PDF", "application/pdf")).toBe("pdf");
    expect(kindFromName("a.jpeg", "")).toBe("image");
    expect(kindFromName("a.docx", "application/octet-stream")).toBe("docx");
    expect(kindFromName("a.csv", "application/vnd.ms-excel")).toBe("csv");
    expect(kindFromName("a.markdown", "text/plain")).toBe("md");
  });

  it("rejects unknown extensions and contradicting declared types", () => {
    expect(kindFromName("a.exe", "")).toBeNull();
    expect(kindFromName("a.doc", "application/msword")).toBeNull();
    expect(kindFromName("a.pdf", "text/html")).toBeNull();
    expect(kindFromName("noextension", "application/pdf")).toBeNull();
  });

  it("lists accepted types for the input and the upload token", () => {
    expect(acceptAttribute(["pdf", "image"])).toBe(".pdf,application/pdf,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp");
    expect(allowedContentTypes(["pdf"])).toEqual(["application/octet-stream", "application/pdf"]);
    expect(canonicalMime("image", "photo.webp")).toBe("image/webp");
    expect(canonicalMime("md", "notes.md")).toBe("text/markdown");
  });
});

describe("magic bytes", () => {
  it("recognises PDFs and images from their bytes", () => {
    expect(isPdf(PDF_HEADER)).toBe(true);
    expect(isPdf(text("not a pdf"))).toBe(false);
    expect(imageType(PNG_HEADER)).toBe("image/png");
    expect(imageType(JPEG_HEADER)).toBe("image/jpeg");
    expect(imageType(WEBP_HEADER)).toBe("image/webp");
    expect(imageType(PDF_HEADER)).toBeNull();
  });

  it("decodes UTF-8 text, drops a BOM and refuses binary", () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...text("Olúwadámilọ́lá")]))).toBe("Olúwadámilọ́lá");
    expect(decodeText(new Uint8Array([0x61, 0x00, 0x62]))).toBeNull();
    expect(decodeText(new Uint8Array([0xc3, 0x28]))).toBeNull();
  });

  it("tells Office formats apart by their content types and main part", async () => {
    const [docx, pptx, xlsx] = await Promise.all([makeDocx(["Hello"]), makePptx([["Hi"]]), makeXlsx({ S: [["a"]] })]);
    expect(await officeKind(docx)).toBe("docx");
    expect(await officeKind(pptx)).toBe("pptx");
    expect(await officeKind(xlsx)).toBe("xlsx");
    expect(await matchesKind("docx", pptx)).toBe(false);
    expect(await matchesKind("xlsx", xlsx)).toBe(true);
  });

  it("rejects files whose bytes do not match the claimed kind", async () => {
    expect(await matchesKind("pdf", PNG_HEADER)).toBe(false);
    expect(await matchesKind("image", PDF_HEADER)).toBe(false);
    expect(await matchesKind("txt", PDF_HEADER)).toBe(false);
    expect(await matchesKind("csv", await makeDocx(["x"]))).toBe(false);
    expect(await matchesKind("docx", text("PK but not really"))).toBe(false);
    expect(await matchesKind("md", text("# Title\n\nBody"))).toBe(true);
  });
});

describe("extraction", () => {
  it("reads DOCX paragraphs", async () => {
    const result = await extractDocx(await makeDocx(["Chapter One", "Students & teachers <both> took part."]));
    expect(result.text).toContain("Chapter One");
    expect(result.text).toContain("Students & teachers <both> took part.");
    expect(result.pages).toBeNull();
  });

  it("reads PPTX slides in numeric order with one page per slide", async () => {
    const slides = Array.from({ length: 11 }, (_, i) => [`Slide title ${i + 1}`, ["Point ", "A & B"]]);
    const result = await extractPptx(await makePptx(slides));
    expect(result.pageCount).toBe(11);
    expect(result.pages?.map((p) => p.page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(result.pages?.[9].text).toBe("Slide title 10\nPoint A & B");
    expect(result.text.startsWith("Slide 1\nSlide title 1")).toBe(true);
  });

  it("joins runs within a paragraph and decodes entities", () => {
    expect(slideText('<a:p><a:r><a:t>Grow</a:t></a:r><a:r><a:t xml:space="preserve">th &amp; yield &#8212; 5%</a:t></a:r></a:p>')).toBe(
      "Growth & yield — 5%",
    );
  });

  it("reads XLSX sheets as comma-separated rows using cached formula results", async () => {
    const bytes = await makeXlsx({
      Scores: [
        ["Name", "Score", "Note"],
        ["Ada", 71, "good, steady"],
        ["Total", { formula: "SUM(B2:B2)", result: 71 }, null],
      ],
      Empty: [],
    });
    const result = await extractXlsx(bytes);
    expect(result.text).toBe('Sheet: Scores\nName,Score,Note\nAda,71,"good, steady"\nTotal,71');
    expect(cellText({ richText: [{ text: "a" }, { text: "b" }] })).toBe("ab");
  });

  it("reads plain text and refuses invalid UTF-8", () => {
    expect(extractPlainText(text("a,b\r\n1,2\r\n")).text).toBe("a,b\n1,2");
    expect(() => extractPlainText(new Uint8Array([0xff, 0xfe, 0x00]))).toThrow(ExtractionError);
  });

  it("reports damaged Office files as unreadable", async () => {
    await expect(extractPptx(text("garbage"))).rejects.toMatchObject({ code: "corrupt" });
    await expect(extractDocx(text("garbage"))).rejects.toMatchObject({ code: "corrupt" });
    await expect(extractXlsx(text("garbage"))).rejects.toMatchObject({ code: "corrupt" });
  });
});

describe("derived text", () => {
  it("keeps page numbers through storage so citations can show them", () => {
    const stored = joinPages([
      { page: 1, text: "First page." },
      { page: 3, text: "Third page." },
    ]);
    expect(splitPages(stored)).toEqual({
      numbered: true,
      pages: [
        { page: 1, text: "First page." },
        { page: 3, text: "Third page." },
      ],
    });
    expect(plainOf(stored)).toBe("First page.\n\nThird page.");
  });

  it("treats unmarked text as one unnumbered page and chunks it without page numbers", () => {
    const chunks = chunkDerived("A paragraph about reading outcomes in Lagos schools. ".repeat(20));
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.every((c) => c.page === null && c.pageEnd === null)).toBe(true);
    const paged = chunkDerived(joinPages([{ page: 4, text: "Results on page four. ".repeat(10) }]));
    expect(paged[0].page).toBe(4);
  });

  it("previews about 2,000 characters without page markers", () => {
    const preview = previewOf(joinPages([{ page: 1, text: "word ".repeat(1000) }]));
    expect(preview.length).toBeLessThanOrEqual(PREVIEW_CHARS + 1);
    expect(preview).not.toContain("[[page:");
    expect(preview.endsWith("…")).toBe(true);
  });
});
