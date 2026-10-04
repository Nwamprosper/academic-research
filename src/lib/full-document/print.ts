import "server-only";
import type { FullDocumentAction } from "@/lib/billing/full-document-pricing";
import { storedBrief, type Brief } from "@/lib/brief/schema";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { db } from "@/lib/db";
import { buildCover, type CoverPage } from "@/lib/export/cover";
import type { DocumentLayout } from "@/lib/templates/layout";
import type { ResolvedTemplate } from "@/lib/templates/schema";
import { readSetup } from "./types";

export type FrontContent = { dedication?: string; acknowledgement?: string; abstract?: string; keywords?: string[] };

export type FullDocumentPrint = {
  cover: CoverPage;
  brief: Brief | null;
  template: ResolvedTemplate;
  frontContent: FrontContent;
  appendices: boolean;
};

function parseJsonObject(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** The written preliminary pages of a document (dedication, acknowledgement, abstract and keywords). */
export function frontContentOf(segments: { key: string; rawContent: string | null }[]): FrontContent {
  const prelims = parseJsonObject(segments.find((s) => s.key === "prelims")?.rawContent ?? null);
  const abstract = parseJsonObject(segments.find((s) => s.key === "abstract")?.rawContent ?? null);
  const keywords = Array.isArray(abstract.keywords) ? abstract.keywords.filter((k): k is string => typeof k === "string" && k.trim().length > 0) : [];
  return {
    dedication: str(prelims.dedication),
    acknowledgement: str(prelims.acknowledgement),
    abstract: str(abstract.abstract),
    ...(keywords.length ? { keywords } : {}),
  };
}

/**
 * What the PDF of a finished full document needs beyond the output: the cover (the document's type and
 * the supervisor confirmed at setup), the written preliminary pages, the frozen template and whether the
 * template asks for appendices.
 */
export async function fullDocumentPrint(
  outputId: string,
  project: { topic: string; title: string | null; briefJson: unknown; briefConfirmedAt: Date | null },
  now: Date,
): Promise<FullDocumentPrint | null> {
  const doc = await db.fullDocument.findUnique({
    where: { outputId },
    select: { coinAction: true, setup: true, templateSnapshot: true, segments: { where: { key: { in: ["prelims", "abstract"] } }, select: { key: true, rawContent: true } } },
  });
  if (!doc) return null;
  const setup = readSetup(doc.setup);
  const stored = storedBrief(project);
  const brief = stored ? { ...stored, supervisor: setup.supervisor || stored.supervisor } : null;
  const template = doc.templateSnapshot as ResolvedTemplate;
  const documentType = FULL_DOCUMENT_COPY.documentTypes[doc.coinAction as FullDocumentAction];
  return {
    cover: buildCover({ brief, project: { topic: project.topic, title: project.title ?? "" }, kind: "full-document", documentType, now }),
    brief,
    template,
    frontContent: frontContentOf(doc.segments),
    appendices: template.structure.back_matter.some((b) => b.type === "appendices" && b.requirement !== "optional"),
  };
}

/** The export layout with the document's frozen structure and formatting (the reference style stays the export's). */
export function frozenLayout(layout: DocumentLayout, template: ResolvedTemplate): DocumentLayout {
  const formatting = { ...template.formatting, citation: layout.formatting.citation };
  return {
    ...layout,
    template: { ...template, formatting },
    formatting,
    front: template.structure.front_matter.filter((f) => f.type !== "cover_page" && f.type !== "title_page"),
  };
}
