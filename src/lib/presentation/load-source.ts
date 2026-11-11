import "server-only";
import { db } from "@/lib/db";
import { GenerationInputError } from "@/lib/generation/config";
import { fileChunks } from "@/lib/generation/store";
import { OUTPUT_COPY } from "@/lib/copy";
import { readBlob } from "@/lib/uploads/blob";
import { extractDocxStructure, extractPdfStructure, type SourceDoc } from "@/lib/uploads/docx-structure";
import { ExtractionError } from "@/lib/uploads/extract";
import { blocksFromPlainText, numberBlocks } from "./source-doc";

/** Kinds read straight from the original file, with headings, tables and images. */
const STRUCTURED = new Set(["docx", "pdf"]);

/** Order of preference when a project holds several ready files: a Word document, then a PDF, then anything else. */
const PREFERRED = ["docx", "pdf"];

export function pickSourceFile<T extends { kind: string }>(files: T[]): T | undefined {
  for (const kind of PREFERRED) {
    const found = files.find((f) => f.kind === kind);
    if (found) return found;
  }
  return files[0];
}

/**
 * The uploaded file as numbered blocks and images. Word and PDF files are read again from storage for their
 * structure and pictures; other kinds (text, slides, spreadsheets, photographed pages) use the text already
 * extracted when they were uploaded.
 */
export async function loadSourceDoc(userId: string, projectId: string, fileId: string): Promise<{ doc: SourceDoc; name: string }> {
  const file = await db.projectFile.findFirst({
    where: { id: fileId, userId, projectId, status: "ready" },
    select: { id: true, kind: true, originalName: true, blobPath: true, bytes: true },
  });
  if (!file) throw new GenerationInputError(OUTPUT_COPY.errors.noText);
  try {
    if (STRUCTURED.has(file.kind)) {
      const bytes = await readBlob(file.blobPath, file.bytes + 1).catch(() => null);
      if (bytes) {
        const doc = file.kind === "docx" ? await extractDocxStructure(bytes) : await extractPdfStructure(bytes);
        return { doc, name: file.originalName };
      }
    }
  } catch (error) {
    if (!(error instanceof ExtractionError)) throw error;
  }
  const chunks = await fileChunks([file.id]);
  const text = chunks.map((c) => c.text).join("\n\n");
  const blocks = numberBlocks(blocksFromPlainText(text));
  if (!blocks.length) throw new GenerationInputError(OUTPUT_COPY.errors.noText);
  return { doc: { blocks, images: [], skippedImages: [], origin: "text", pageCount: null }, name: file.originalName };
}
