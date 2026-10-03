/** Minimal but valid Office files generated in memory for the extraction tests. */
import JSZip from "jszip";

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE_DOC = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";

const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function contentTypes(overrides: Record<string, string>): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    ...Object.entries(overrides).map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`),
    "</Types>",
  ].join("");
}

function rootRels(target: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${OFFICE_DOC}" Target="${target}"/></Relationships>`;
}

async function bytesOf(zip: JSZip): Promise<Uint8Array> {
  return zip.generateAsync({ type: "uint8array" });
}

export async function makeDocx(paragraphs: string[]): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    contentTypes({ "/word/document.xml": "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml" }),
  );
  zip.file("_rels/.rels", rootRels("word/document.xml"));
  const body = paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(p)}</w:t></w:r></w:p>`).join("");
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W_NS}"><w:body>${body}</w:body></w:document>`);
  return bytesOf(zip);
}

/** Each slide is a list of paragraphs; a paragraph given as an array is split into several runs. */
export async function makePptx(slides: (string | string[])[][]): Promise<Uint8Array> {
  const zip = new JSZip();
  const overrides: Record<string, string> = {
    "/ppt/presentation.xml": "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
  };
  slides.forEach((_, i) => {
    overrides[`/ppt/slides/slide${i + 1}.xml`] = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";
  });
  zip.file("[Content_Types].xml", contentTypes(overrides));
  zip.file("_rels/.rels", rootRels("ppt/presentation.xml"));
  zip.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:p="${P_NS}"/>`);
  // Written in reverse order so the test checks numeric (not insertion) ordering, including slide10 > slide2.
  [...slides.entries()].reverse().forEach(([i, paragraphs]) => {
    const body = paragraphs
      .map((p) => `<a:p>${(Array.isArray(p) ? p : [p]).map((run) => `<a:r><a:t>${escapeXml(run)}</a:t></a:r>`).join("")}</a:p>`)
      .join("");
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:p="${P_NS}" xmlns:a="${A_NS}"><p:cSld><p:spTree><p:sp><p:txBody>${body}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    );
  });
  return bytesOf(zip);
}

export async function makeXlsx(sheets: Record<string, (string | number | null | { formula: string; result: number })[][]>): Promise<Uint8Array> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = workbook.addWorksheet(name);
    for (const row of rows) sheet.addRow(row);
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

export const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
export const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
export const WEBP_HEADER = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
export const PDF_HEADER = new TextEncoder().encode("%PDF-1.7\n%\xe2\xe3\n1 0 obj\n");
