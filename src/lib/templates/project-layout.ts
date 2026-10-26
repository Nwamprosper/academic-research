import "server-only";
import { formatGuideForProject } from "./format-guide-ai";
import type { ProjectFormatGuide } from "./format-guide";
import { instructionTexts, parseFormatText } from "./instruction";
import { cachedDiff, instructionDiffsForProject, readFormatCache } from "./instruction-ai";
import { resolveLayout, type CitationStyleId, type DocumentLayout, type LayoutKind } from "./layout";

/**
 * The full layout of one of a project's documents: template root → Nigerian layer → the project's
 * format guide → the typed document format (brief) → this document's instructions → citation style.
 * `read: true` (PDF export, the full document) may call the format readers and caches their results;
 * `read: false` (pages) uses cached readings only, else the offline regex reader, and never calls a model.
 */
export async function resolveProjectLayout(input: {
  kind: LayoutKind;
  project: { id: string; projectType: string | null; formatCache: unknown; /** The saved school format; null is the default. */ schoolFormat?: string | null };
  /** The confirmed brief's document_format. */
  documentFormat?: string | null;
  /** The confirmed brief's country; it picks the country layer. */
  country?: string | null;
  /** This document's own instructions (used only when they mention format). */
  instructions?: string | null;
  citationStyle?: CitationStyleId;
  read: boolean;
}): Promise<{ layout: DocumentLayout; guide: ProjectFormatGuide | null }> {
  const texts = instructionTexts(input.documentFormat, input.instructions);
  const [guide, diffs] = await Promise.all([
    formatGuideForProject(input.project.id, { read: input.read }),
    input.read
      ? instructionDiffsForProject(input.project.id, input.project.formatCache, texts)
      : Promise.resolve(texts.map((text) => cachedDiff(readFormatCache(input.project.formatCache), text) ?? parseFormatText(text))),
  ]);
  const layout = resolveLayout({
    kind: input.kind,
    workType: input.project.projectType,
    school: input.project.schoolFormat,
    country: input.country,
    guide: guide?.diff,
    diffs,
    citationStyle: input.citationStyle,
  });
  return { layout, guide };
}
