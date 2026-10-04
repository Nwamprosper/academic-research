import "server-only";
import { AIError } from "@/lib/ai/errors";
import { generate, type GenerateOptions } from "@/lib/ai/generate";
import { API_KEY_ENV, resolveRoute } from "@/lib/ai/models";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { loadDerivedText } from "@/lib/uploads/index-file";
import { FORMAT_GUIDE_VERSION, readStoredGuideDiff, type ProjectFormatGuide, type StoredGuideDiff } from "./format-guide";
import { FORMAT_GUIDE_SYSTEM } from "./format-prompt";
import { formatTextHash, parseFormatText, type TemplateDiff } from "./instruction";
import { parseFormatOutput } from "./instruction-ai";

/**
 * Reads the project's format guide (a file with role "format_guide") into a user_upload diff with
 * Claude Sonnet ("format-guide" task: formatting and structure only, never content), caches it on the
 * file (`ProjectFile.formatDiff`, keyed by the hash of the file's text) and falls back to the offline
 * regex reader without an API key or when the reader fails. A fallback result is read again by the
 * model once it is available. Reading the guide costs no coins.
 */
export const FORMAT_GUIDE_TASK = "format-guide" as const;
/** Only the start of a long guide or sample document is read (formatting rules come early). */
export const MAX_GUIDE_CHARS = 60_000;

export function guideText(text: string): string {
  return text.slice(0, MAX_GUIDE_CHARS).trim();
}

export function guideTextHash(text: string): string {
  return formatTextHash(guideText(text), FORMAT_GUIDE_VERSION);
}

export function buildFormatGuideMessages(text: string) {
  const safe = guideText(text).replace(/<\/?format_guide>/gi, "");
  return [
    {
      role: "user" as const,
      content: `<format_guide>\n${safe}\n</format_guide>\n\nReturn the JSON diff for the formatting and structure this document requires.`,
    },
  ];
}

export function formatGuideReaderAvailable(): boolean {
  return Boolean(process.env[API_KEY_ENV[resolveRoute(FORMAT_GUIDE_TASK).provider]]?.trim());
}

/** The reader's diff for a guide's text, or null when it is unavailable or its output is unusable. Never throws for provider errors. */
export async function readFormatGuide(text: string, options: GenerateOptions = {}): Promise<TemplateDiff | null> {
  if (!options.adapters && !formatGuideReaderAvailable()) return null;
  try {
    const result = await generate({ task: FORMAT_GUIDE_TASK, system: FORMAT_GUIDE_SYSTEM, messages: buildFormatGuideMessages(text) }, options);
    return parseFormatOutput(result.text);
  } catch (error) {
    if (!(error instanceof AIError)) console.error(JSON.stringify({ event: "format_guide.reader_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return null;
  }
}

/**
 * The diff for a guide's text: the stored one when it matches the text (and came from the reader, or the
 * reader is still unavailable), else a new reading, else the regex fallback. `changed` means "store it".
 */
export async function resolveGuideDiff(
  text: string,
  stored: StoredGuideDiff | null,
  options: GenerateOptions & { now?: Date } = {},
): Promise<{ stored: StoredGuideDiff; changed: boolean }> {
  const hash = guideTextHash(text);
  const current = stored?.hash === hash ? stored : null;
  const readerAvailable = Boolean(options.adapters) || formatGuideReaderAvailable();
  if (current && (current.source === "reader" || !readerAvailable)) return { stored: current, changed: false };
  const at = (options.now ?? new Date()).toISOString();
  const read = await readFormatGuide(text, options);
  if (read) return { stored: { hash, version: FORMAT_GUIDE_VERSION, diff: read, source: "reader", at }, changed: true };
  if (current) return { stored: current, changed: false };
  return { stored: { hash, version: FORMAT_GUIDE_VERSION, diff: parseFormatText(guideText(text)), source: "fallback", at }, changed: true };
}

const GUIDE_SELECT = {
  id: true,
  originalName: true,
  role: true,
  status: true,
  derivedText: true,
  derivedTextPath: true,
  formatDiff: true,
} satisfies Prisma.ProjectFileSelect;

type GuideRow = Prisma.ProjectFileGetPayload<{ select: typeof GUIDE_SELECT }>;

async function analyse(file: GuideRow, options: GenerateOptions & { now?: Date }): Promise<StoredGuideDiff | null> {
  if (file.role !== "format_guide" || file.status !== "ready") return null;
  const text = await loadDerivedText(file);
  if (!text?.trim()) return null;
  const { stored, changed } = await resolveGuideDiff(text, readStoredGuideDiff(file.formatDiff), options);
  if (changed) {
    try {
      await db.projectFile.updateMany({ where: { id: file.id, role: "format_guide" }, data: { formatDiff: stored as unknown as Prisma.InputJsonValue } });
    } catch (error) {
      console.error(JSON.stringify({ event: "format_guide.cache_write_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  console.info(JSON.stringify({ event: "format_guide.read", fileId: file.id, source: stored.source, cached: !changed }));
  return stored;
}

/** Reads (or re-reads) one file marked as format guide once it is ready. Null when it is not a ready guide. */
export async function analyseFormatGuide(fileId: string, options: GenerateOptions & { now?: Date } = {}): Promise<StoredGuideDiff | null> {
  const file = await db.projectFile.findUnique({ where: { id: fileId }, select: GUIDE_SELECT });
  return file ? analyse(file, options) : null;
}

/**
 * The project's active format guide (the newest ready file with role "format_guide"), for layouts.
 * `read: true` (exports, the full document) reads the guide when it has no usable stored diff;
 * otherwise (pages) only the stored diff is used, or the regex fallback over the inline text.
 */
export async function formatGuideForProject(
  projectId: string,
  options: GenerateOptions & { read?: boolean; now?: Date } = {},
): Promise<ProjectFormatGuide | null> {
  const file = await db.projectFile.findFirst({
    where: { projectId, role: "format_guide", status: "ready" },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    select: GUIDE_SELECT,
  });
  if (!file) return null;
  let stored = options.read ? await analyse(file, options) : readStoredGuideDiff(file.formatDiff);
  if (!stored && !options.read && file.derivedText?.trim()) {
    stored = { hash: guideTextHash(file.derivedText), version: FORMAT_GUIDE_VERSION, diff: parseFormatText(guideText(file.derivedText)), source: "fallback", at: new Date(0).toISOString() };
  }
  return { fileId: file.id, name: file.originalName, diff: stored?.diff ?? {}, source: stored?.source ?? null };
}
