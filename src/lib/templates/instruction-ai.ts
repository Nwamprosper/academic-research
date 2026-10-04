import "server-only";
import { AIError } from "@/lib/ai/errors";
import { generate, type GenerateOptions } from "@/lib/ai/generate";
import { API_KEY_ENV, resolveRoute } from "@/lib/ai/models";
import { db } from "@/lib/db";
import { FORMAT_SYSTEM } from "./format-prompt";
import { formatTextHash, isEmptyDiff, parseFormatText, sanitiseDiff, type TemplateDiff } from "./instruction";

/**
 * Reads the user's format text into a user_instruction diff with Claude Sonnet (routed like other
 * structured extraction), caches the result per project and text hash in `Project.formatCache`, and
 * falls back to the offline regex reader when the reader is unavailable or fails. Exports therefore call
 * the model at most once per distinct format text.
 */
export const FORMAT_TASK = "extract-fields" as const;
/** Bump when the prompt or diff shape changes: older cache entries are then ignored. */
export const FORMAT_PROMPT_VERSION = "v1";
const MAX_ENTRIES = 12;
const MAX_OUTPUT_TOKENS = 1_500;

export { FORMAT_SYSTEM };

export function buildFormatMessages(text: string) {
  const safe = text.replace(/<\/?format_text>/gi, "");
  return [{ role: "user" as const, content: `<format_text>\n${safe.trim()}\n</format_text>\n\nReturn the JSON diff for the format stated above.` }];
}

/** Tolerant parse: strips code fences and surrounding text, then sanitises. Null when there is no JSON object. */
export function parseFormatOutput(text: string): TemplateDiff | null {
  const trimmed = text.trim();
  const body = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)?.[1] ?? trimmed;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return sanitiseDiff(JSON.parse(body.slice(start, end + 1)));
  } catch {
    return null;
  }
}

export function formatReaderAvailable(): boolean {
  return Boolean(process.env[API_KEY_ENV[resolveRoute(FORMAT_TASK).provider]]?.trim());
}

/** The reader's diff for one text, or null when it is unavailable or its output is unusable. Never throws for provider errors. */
export async function readFormatText(text: string, options: GenerateOptions = {}): Promise<TemplateDiff | null> {
  if (!options.adapters && !formatReaderAvailable()) return null;
  try {
    const result = await generate({ task: FORMAT_TASK, system: FORMAT_SYSTEM, messages: buildFormatMessages(text), maxTokens: MAX_OUTPUT_TOKENS }, options);
    return parseFormatOutput(result.text);
  } catch (error) {
    // Any failure falls back to the offline reader; an export never fails because of the format text.
    if (!(error instanceof AIError)) console.error(JSON.stringify({ event: "format.reader_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return null;
  }
}

/* ---------------------------------------------------------------- cache */

export type FormatCacheEntry = { diff: TemplateDiff; at: string };
export type FormatCache = { entries: Record<string, FormatCacheEntry> };

/** The stored cache, tolerating anything malformed (it is rebuilt as needed). */
export function readFormatCache(value: unknown): FormatCache {
  const entries: Record<string, FormatCacheEntry> = {};
  const raw = value && typeof value === "object" ? (value as { entries?: unknown }).entries : null;
  if (raw && typeof raw === "object") {
    for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[0-9a-f]{8}$/.test(key) || !entry || typeof entry !== "object") continue;
      const e = entry as { diff?: unknown; at?: unknown };
      entries[key] = { diff: sanitiseDiff(e.diff), at: typeof e.at === "string" ? e.at : new Date(0).toISOString() };
    }
  }
  return { entries };
}

export function cachedDiff(cache: FormatCache, text: string): TemplateDiff | undefined {
  return cache.entries[formatTextHash(text, FORMAT_PROMPT_VERSION)]?.diff;
}

export type DiffSource = "cache" | "reader" | "fallback";

/**
 * One diff per text: from the cache, else from the reader (added to the cache), else from the regex
 * fallback (not cached, so the reader is tried again next time). The cache keeps the newest entries.
 */
export async function resolveInstructionDiffs(
  texts: string[],
  cache: FormatCache,
  options: GenerateOptions & { now?: Date } = {},
): Promise<{ diffs: TemplateDiff[]; sources: DiffSource[]; cache: FormatCache; changed: boolean }> {
  const entries = { ...cache.entries };
  const sources: DiffSource[] = [];
  let changed = false;
  const diffs = await Promise.all(
    texts.map(async (text, i) => {
      const key = formatTextHash(text, FORMAT_PROMPT_VERSION);
      if (entries[key]) {
        sources[i] = "cache";
        return entries[key].diff;
      }
      const read = await readFormatText(text, options);
      if (read) {
        entries[key] = { diff: read, at: (options.now ?? new Date()).toISOString() };
        changed = true;
        sources[i] = "reader";
        return read;
      }
      sources[i] = "fallback";
      return parseFormatText(text);
    }),
  );
  const kept = Object.entries(entries)
    .sort(([, a], [, b]) => b.at.localeCompare(a.at))
    .slice(0, MAX_ENTRIES);
  return { diffs, sources, cache: { entries: Object.fromEntries(kept) }, changed };
}

/**
 * Diffs for a project's export, saving new reader results to `Project.formatCache`. The cache is written
 * with raw SQL so it does not bump `Project.updatedAt` (which orders the project lists). A failed write
 * only costs a repeat reading next time.
 */
export async function instructionDiffsForProject(projectId: string, stored: unknown, texts: string[]): Promise<TemplateDiff[]> {
  if (!texts.length) return [];
  const result = await resolveInstructionDiffs(texts, readFormatCache(stored));
  if (result.changed) {
    try {
      await db.$executeRaw`UPDATE "Project" SET "formatCache" = ${JSON.stringify(result.cache)}::jsonb WHERE "id" = ${projectId}`;
    } catch (error) {
      console.error(JSON.stringify({ event: "format.cache_write_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  console.info(JSON.stringify({ event: "format.instructions", sources: result.sources, empty: result.diffs.filter(isEmptyDiff).length }));
  return result.diffs;
}
