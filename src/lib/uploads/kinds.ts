import type { CiteMeta } from "./cite-meta";
/** Client-safe upload kinds, file-type rules, names and paths shared by the upload UI and the server. */
import type { ActionId } from "@/lib/billing/defaults";
import type { FileRole } from "@/lib/templates/format-guide";

export const UPLOAD_KINDS = ["pdf", "image", "docx", "pptx", "txt", "md", "csv", "xlsx"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const FILE_STATUSES = ["pending", "uploaded", "processing", "ready", "failed"] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

type KindRule = { extensions: string[]; mimes: string[] };

/** Accepted extensions and declared content types per kind (the real type is checked from the bytes). */
export const KIND_RULES: Record<UploadKind, KindRule> = {
  pdf: { extensions: ["pdf"], mimes: ["application/pdf"] },
  image: { extensions: ["png", "jpg", "jpeg", "webp"], mimes: ["image/png", "image/jpeg", "image/webp"] },
  docx: { extensions: ["docx"], mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"] },
  pptx: { extensions: ["pptx"], mimes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"] },
  txt: { extensions: ["txt"], mimes: ["text/plain"] },
  md: { extensions: ["md", "markdown"], mimes: ["text/markdown", "text/x-markdown", "text/plain"] },
  csv: { extensions: ["csv"], mimes: ["text/csv", "application/vnd.ms-excel", "text/plain"] },
  xlsx: { extensions: ["xlsx"], mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"] },
};

/** Coin action charged when a file of this kind is processed. */
export const ACTION_FOR_KIND: Record<UploadKind, ActionId> = {
  pdf: "process-pdf",
  image: "read-image",
  docx: "process-file",
  pptx: "process-file",
  txt: "process-file",
  md: "process-file",
  csv: "process-file",
  xlsx: "process-file",
};

/** Older Word files (.doc, Word 97-2003) cannot be read here; the student saves them as .docx first. */
export function isLegacyWord(name: string): boolean {
  return extensionOf(name) === "doc";
}

export function isUploadKind(value: unknown): value is UploadKind {
  return typeof value === "string" && (UPLOAD_KINDS as readonly string[]).includes(value);
}

export function extensionOf(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

/**
 * Kind from the file name and the browser's declared type. The extension decides; a declared type is
 * accepted when it matches the kind or is empty / generic (browsers often send "" or octet-stream).
 */
export function kindFromName(name: string, declaredType: string): UploadKind | null {
  const ext = extensionOf(name);
  const type = declaredType.split(";")[0].trim().toLowerCase();
  for (const kind of UPLOAD_KINDS) {
    const rule = KIND_RULES[kind];
    if (!rule.extensions.includes(ext)) continue;
    if (!type || type === "application/octet-stream" || rule.mimes.includes(type)) return kind;
    return null;
  }
  return null;
}

/** Canonical content type stored for a kind (images keep their own subtype). */
export function canonicalMime(kind: UploadKind, name: string): string {
  if (kind === "image") {
    const ext = extensionOf(name);
    return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  }
  if (kind === "md") return "text/markdown";
  return KIND_RULES[kind].mimes[0];
}

/** Content types the upload token allows for the plan's kinds. */
export function allowedContentTypes(kinds: readonly string[]): string[] {
  const types = new Set<string>(["application/octet-stream"]);
  for (const kind of kinds) if (isUploadKind(kind)) for (const mime of KIND_RULES[kind].mimes) types.add(mime);
  return [...types];
}

/** `accept` attribute for the file input. */
export function acceptAttribute(kinds: readonly string[]): string {
  return kinds
    .filter(isUploadKind)
    .flatMap((kind) => [...KIND_RULES[kind].extensions.map((e) => `.${e}`), ...KIND_RULES[kind].mimes.filter((m) => m !== "text/plain")])
    .filter((value, i, all) => all.indexOf(value) === i)
    .join(",");
}

const MAX_NAME = 80;

/**
 * Safe object name: ASCII letters, digits, dot, dash and underscore only, at most 80 characters, the
 * extension kept. Accents are removed first ("Résumé" → "Resume"); nothing else from the name survives.
 */
export function sanitiseName(name: string): string {
  const ascii = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "");
  const base = ascii.split(/[\\/]/).pop() ?? "";
  const ext = extensionOf(base);
  const stem = (ext ? base.slice(0, -(ext.length + 1)) : base)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[-.]+|[-.]+$/g, "")
    .replace(/-{2,}/g, "-");
  const suffix = ext ? `.${ext}` : "";
  const room = Math.max(1, MAX_NAME - suffix.length);
  const safeStem = stem.slice(0, room).replace(/[-.]+$/g, "") || "file";
  return `${safeStem}${suffix}`;
}

/** Display name stored for the user (control characters removed, trimmed, capped). */
export function displayName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return (clean.split(/[\\/]/).pop() || "file").slice(0, 200);
}

export function uploadPath(userId: string, projectId: string, fileId: string, safeName: string): string {
  return `uploads/${userId}/${projectId}/${fileId}-${safeName}`;
}

export function derivedPath(userId: string, projectId: string, fileId: string): string {
  return `derived/${userId}/${projectId}/${fileId}.txt`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** What the Files section receives for each file. Never contains blob URLs or paths. */
export type FileItem = {
  id: string;
  kind: UploadKind;
  name: string;
  bytes: number;
  pages: number | null;
  status: FileStatus;
  error: string | null;
  preview: string | null;
  userConfirmedText: boolean;
  coinsCharged: number;
  /** In the search index. Files are indexed when processing finishes; a failed attempt is retried on the next drafting run. */
  indexed: boolean;
  /** Failed after the upload was verified: processing can be tried again. */
  retryable: boolean;
  /** "material" (a source), "chapter_upload" (the user's own chapter) or "format_guide" (one per project). */
  role: FileRole;
  /** Citation details (authors, year, title, source, DOI); null for files that are not PDFs. */
  cite: CiteMeta | null;
  createdAt: string;
};

export type StorageSummary = { usedBytes: number; quotaBytes: number };
