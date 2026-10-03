/**
 * Real file type from the bytes, never from the name or the declared type. Office files are zip
 * archives, so their `[Content_Types].xml` and main part are checked too.
 */
import JSZip from "jszip";
import type { UploadKind } from "./kinds";

export type ImageType = "image/png" | "image/jpeg" | "image/webp";

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, Math.min(end, bytes.length)));

export function isPdf(bytes: Uint8Array): boolean {
  // The header may follow a few bytes of junk; PDF readers accept it within the first 1 KB.
  return new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-");
}

export function imageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG" && bytes[4] === 0x0d && bytes[5] === 0x0a) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  return null;
}

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** UTF-8 text (BOM allowed) with no NUL bytes; returns the decoded text or null. */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  } catch {
    return null;
  }
}

const OFFICE_PARTS: Record<"docx" | "pptx" | "xlsx", { part: string; contentType: string }> = {
  docx: { part: "word/document.xml", contentType: "wordprocessingml.document.main+xml" },
  pptx: { part: "ppt/presentation.xml", contentType: "presentationml.presentation.main+xml" },
  xlsx: { part: "xl/workbook.xml", contentType: "spreadsheetml.sheet.main+xml" },
};

/** Total uncompressed size allowed inside an Office archive (zip-bomb guard). */
export const MAX_UNZIPPED_BYTES = 300 * 1024 * 1024;

export async function loadZip(bytes: Uint8Array): Promise<JSZip | null> {
  try {
    return await JSZip.loadAsync(bytes, { checkCRC32: false });
  } catch {
    return null;
  }
}

function unzippedSize(zip: JSZip): number {
  let total = 0;
  zip.forEach((_, entry) => {
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
    total += typeof size === "number" ? size : 0;
  });
  return total;
}

/** Which Office kind a zip is, from its `[Content_Types].xml` and main part, or null. */
export async function officeKind(bytes: Uint8Array): Promise<"docx" | "pptx" | "xlsx" | null> {
  if (!isZip(bytes)) return null;
  const zip = await loadZip(bytes);
  if (!zip) return null;
  if (unzippedSize(zip) > MAX_UNZIPPED_BYTES) return null;
  const types = zip.file("[Content_Types].xml");
  if (!types) return null;
  const xml = await types.async("string");
  for (const kind of ["docx", "pptx", "xlsx"] as const) {
    const { part, contentType } = OFFICE_PARTS[kind];
    if (zip.file(part) && xml.includes(contentType)) return kind;
  }
  return null;
}

/** Whether the bytes really are a file of `kind`. */
export async function matchesKind(kind: UploadKind, bytes: Uint8Array): Promise<boolean> {
  switch (kind) {
    case "pdf":
      return isPdf(bytes);
    case "image":
      return imageType(bytes) !== null;
    case "docx":
    case "pptx":
    case "xlsx":
      return (await officeKind(bytes)) === kind;
    case "txt":
    case "md":
    case "csv":
      return !isPdf(bytes) && !isZip(bytes) && imageType(bytes) === null && decodeText(bytes) !== null;
  }
}
