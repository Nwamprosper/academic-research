/**
 * The user_upload layer: a file the user marked "Use as format guide" (one per project, the newest wins).
 * Its formatting and structure, read once into a diff and cached on the file (`ProjectFile.formatDiff`),
 * sit above the Nigerian default and below the user's typed format and instructions. Client-safe and pure.
 */
import { sanitiseDiff, type TemplateDiff } from "./instruction";
import type { Template } from "./schema";

export const FILE_ROLES = ["material", "chapter_upload", "format_guide", "figure"] as const;
export type FileRole = (typeof FILE_ROLES)[number];

export function isFileRole(value: unknown): value is FileRole {
  return typeof value === "string" && (FILE_ROLES as readonly string[]).includes(value);
}

/** Bump when the guide prompt or diff shape changes: stored diffs are then read again. */
export const FORMAT_GUIDE_VERSION = "g1";

/** `reader`: read by the model; `fallback`: the offline regex reader (read again once the model is available). */
export type GuideDiffSource = "reader" | "fallback";

/** What `ProjectFile.formatDiff` holds: the diff, keyed by the hash of the guide's text and the prompt version. */
export type StoredGuideDiff = { hash: string; version: string; diff: TemplateDiff; source: GuideDiffSource; at: string };

/** The stored value, tolerating anything malformed (null means "read it again"). The diff is sanitised again. */
export function readStoredGuideDiff(value: unknown): StoredGuideDiff | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<Record<keyof StoredGuideDiff, unknown>>;
  if (typeof v.hash !== "string" || !/^[0-9a-f]{8}$/.test(v.hash) || v.version !== FORMAT_GUIDE_VERSION) return null;
  return {
    hash: v.hash,
    version: v.version,
    diff: sanitiseDiff(v.diff),
    source: v.source === "reader" ? "reader" : "fallback",
    at: typeof v.at === "string" ? v.at : new Date(0).toISOString(),
  };
}

export function formatGuideTemplate(diff: TemplateDiff, parentId: string): Template {
  return {
    template_id: `${parentId}.user_upload.format_guide`,
    version: { label: "user", effective_year: 2026 },
    layer: "user_upload",
    scope: {},
    extends: parentId,
    status: "validated",
    structure: diff.ops?.length ? { ops: diff.ops } : undefined,
    formatting: diff.formatting,
  };
}

/** The active guide of a project, as layouts and the Files section receive it. */
export type ProjectFormatGuide = { fileId: string; name: string; diff: TemplateDiff; source: GuideDiffSource | null };
