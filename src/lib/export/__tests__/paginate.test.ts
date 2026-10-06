import { PDFDocument } from "pdf-lib";
import { getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { paginate, toRoman, type PaginateOptions } from "../paginate";

const A4 = [595.28, 841.89] as [number, number];

async function blank(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(A4);
  return doc.save();
}

const OPTIONS: PaginateOptions = {
  frontNumbers: "lower-roman",
  position: "bottom-center",
  titlePage: true,
  marginsCm: { top: 2.54, right: 2.54, bottom: 2.54, left: 3.81 },
  sizePt: 12,
  sans: false,
};

async function read(bytes: Uint8Array) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const labels = await pdf.getPageLabels();
  const stamps: { text: string; x: number; y: number }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const items = (await (await pdf.getPage(i)).getTextContent()).items.filter((it) => "str" in it && it.str.trim());
    const item = items[0] as { str: string; transform: number[] } | undefined;
    stamps.push(item ? { text: item.str, x: item.transform[4], y: item.transform[5] } : { text: "", x: 0, y: 0 });
  }
  return { pages: pdf.numPages, labels, stamps };
}

describe("toRoman", () => {
  it("writes lower-case Roman numerals", () => {
    expect([1, 2, 4, 9, 14, 40, 90, 400, 1994].map(toRoman)).toEqual(["i", "ii", "iv", "ix", "xiv", "xl", "xc", "cd", "mcmxciv"]);
  });
});

describe("paginate", () => {
  it("numbers preliminary pages in Roman (title page unnumbered) and restarts at 1 for the body", async () => {
    const out = await paginate(await blank(4), await blank(3), OPTIONS);
    const { pages, labels, stamps } = await read(out);
    expect(pages).toBe(7);
    expect(labels).toEqual(["i", "ii", "iii", "iv", "1", "2", "3"]);
    expect(stamps.map((s) => s.text)).toEqual(["", "ii", "iii", "iv", "1", "2", "3"]);
    // Bottom-centre, inside the bottom margin.
    expect(stamps[4].y).toBeLessThan((2.54 * 72) / 2.54);
    expect(Math.abs(stamps[4].x - A4[0] / 2)).toBeLessThan(10);
  });

  it("numbers continuously without a preliminary part or without restarting", async () => {
    const qa = await read(await paginate(null, await blank(2), { ...OPTIONS, titlePage: false }));
    expect(qa.labels).toEqual(["1", "2"]);
    expect(qa.stamps.map((s) => s.text)).toEqual(["1", "2"]);
    const continuous = await read(await paginate(null, await blank(3), OPTIONS, false));
    expect(continuous.stamps.map((s) => s.text)).toEqual(["", "2", "3"]);
  });

  it("leaves preliminary pages unprinted with 'none' and honours the position", async () => {
    const out = await read(await paginate(await blank(2), await blank(1), { ...OPTIONS, frontNumbers: "none", position: "top-right" }));
    expect(out.stamps.map((s) => s.text)).toEqual(["", "", "1"]);
    expect(out.stamps[2].y).toBeGreaterThan(A4[1] - 72);
    expect(out.stamps[2].x).toBeGreaterThan(A4[0] / 2);
  });

  it("prints running header text on body pages, reduced to plain characters", async () => {
    const out = await paginate(await blank(1), await blank(1), { ...OPTIONS, headerText: "Ọja credit study" });
    const pdf = await getDocumentProxy(new Uint8Array(out));
    const items = (await (await pdf.getPage(2)).getTextContent()).items.map((it) => ("str" in it ? it.str : ""));
    expect(items).toContain("Oja credit study");
  });

  it("draws a light diagonal watermark on every page, after the page numbers", async () => {
    const text = "Prepared with Academic Research — Free plan";
    const out = await paginate(await blank(1), await blank(2), { ...OPTIONS, watermark: text });
    const pdf = await getDocumentProxy(new Uint8Array(out));
    for (let i = 1; i <= pdf.numPages; i++) {
      const items = (await (await pdf.getPage(i)).getTextContent()).items.filter((it) => "str" in it && it.str.trim()) as { str: string; transform: number[] }[];
      const mark = items.find((it) => it.str.includes("Free plan"));
      expect(mark?.str).toBe(text);
      const [a, b] = mark!.transform;
      expect((Math.atan2(b, a) * 180) / Math.PI).toBeCloseTo((Math.atan2(A4[1], A4[0]) * 180) / Math.PI, 0);
    }
    const { stamps } = await read(out);
    // The title page has no number, so its first text is the watermark; body pages still lead with their number.
    expect(stamps.slice(1).map((s) => s.text)).toEqual(["1", "2"]);
    const doc = await PDFDocument.load(out);
    const page = doc.getPage(1);
    const resources = page.node.Resources()!;
    expect(resources.toString()).toContain("ExtGState");
  });

  it("adds no watermark by default", async () => {
    const out = await paginate(null, await blank(1), { ...OPTIONS, titlePage: false });
    const pdf = await getDocumentProxy(new Uint8Array(out));
    const items = (await (await pdf.getPage(1)).getTextContent()).items.map((it) => ("str" in it ? it.str : ""));
    expect(items.join(" ")).not.toContain("Free plan");
  });

  it("prints the export reference small on every page, title page included, and keeps it in the keywords", async () => {
    const out = await paginate(await blank(1), await blank(2), { ...OPTIONS, trace: "Ref K7Q2MZP-WM12345678" });
    const pdf = await getDocumentProxy(new Uint8Array(out));
    for (let i = 1; i <= pdf.numPages; i++) {
      const items = (await (await pdf.getPage(i)).getTextContent()).items.map((it) => ("str" in it ? it.str : ""));
      expect(items).toContain("Ref K7Q2MZP-WM12345678");
    }
    expect((await PDFDocument.load(out)).getKeywords()).toBe("Ref K7Q2MZP-WM12345678");
  });
});
