/**
 * Source records: pure helpers (no database) that normalise, complete and compare the metadata of a source, and
 * drop repeated chunks. A source is a `Paper` row, or an uploaded file's `Document`; every chunk already points
 * to one of them. Unknown fields stay empty and are listed in `missingFields`; nothing is guessed.
 */
import { createHash } from "node:crypto";

export const SOURCE_TYPES = ["journal-article", "book", "chapter", "report", "web-page", "law", "patent", "newspaper"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export type SourceAuthor = { surname: string; initials: string };

export type SourceRecord = {
  doi: string | null;
  title: string | null;
  authors: SourceAuthor[];
  year: number | null;
  /** Journal, newspaper or book title the work appears in. */
  venue: string | null;
  publisher: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  url: string | null;
  type: SourceType | null;
  corporateAuthor: boolean;
  textDepth: "full-text" | "abstract-only";
};

const STOP_WORDS = new Set(["a", "an", "and", "the", "of", "in", "on", "for", "to", "with", "by", "at", "from", "as", "is", "are"]);

/** Lower case, punctuation and stop-words removed, single-spaced. */
export function normalizeTitle(title: string | null | undefined): string {
  if (!title) return "";
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w))
    .join(" ");
}

function bigrams(s: string): Map<string, number> {
  const out = new Map<string, number>();
  const t = s.replace(/\s+/g, " ");
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

/** Dice coefficient over character bigrams of the normalised titles (0 to 1). */
export function titleSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const x = normalizeTitle(a);
  const y = normalizeTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const gx = bigrams(x);
  const gy = bigrams(y);
  let shared = 0;
  for (const [g, n] of gx) shared += Math.min(n, gy.get(g) ?? 0);
  const total = [...gx.values()].reduce((s, n) => s + n, 0) + [...gy.values()].reduce((s, n) => s + n, 0);
  return total ? (2 * shared) / total : 0;
}

export function normalizeDoi(doi: string | null | undefined): string | null {
  if (!doi) return null;
  const d = doi.trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "");
  return /^10\.\d{4,9}\/\S+$/.test(d) ? d : null;
}

/** The first DOI written in a text (for example a first page), or null. */
export function extractDoi(text: string): string | null {
  const m = /\b(10\.\d{4,9}\/[^\s"<>]+)/i.exec(text);
  return m ? normalizeDoi(m[1].replace(/[.,;)\]]+$/, "")) : null;
}

const CORPORATE_WORDS = /\b(organi[sz]ation|ministry|commission|agency|council|bank|institute|association|department|government|bureau|authority|committee|federation|university|union|programme|program)\b/i;

/** "Doe, Jane A." or "Jane A. Doe" into surname and initials; a corporate name keeps its full text as surname. */
export function parseAuthorName(name: string): { author: SourceAuthor; corporate: boolean } {
  const clean = name.trim().replace(/\s+/g, " ");
  if (CORPORATE_WORDS.test(clean)) return { author: { surname: clean, initials: "" }, corporate: true };
  const initialsOf = (given: string) =>
    given
      .split(/[\s.-]+/)
      .filter(Boolean)
      .map((p) => p[0].toUpperCase())
      .join("");
  if (clean.includes(",")) {
    const [surname, given = ""] = clean.split(",", 2);
    return { author: { surname: surname.trim(), initials: initialsOf(given) }, corporate: false };
  }
  const parts = clean.split(" ");
  if (parts.length === 1) return { author: { surname: parts[0], initials: "" }, corporate: false };
  const surname = parts[parts.length - 1];
  return { author: { surname, initials: initialsOf(parts.slice(0, -1).join(" ")) }, corporate: false };
}

export type RecordInput = {
  doi?: string | null;
  title?: string | null;
  authors?: { name: string }[];
  year?: number | null;
  venue?: string | null;
  publisher?: string | null;
  volume?: string | null;
  issue?: string | null;
  pages?: string | null;
  url?: string | null;
  type?: SourceType | null;
  /** True when the full text was ingested. */
  fullText?: boolean;
};

/** Builds a record from what is known; unknown fields stay null or empty. */
export function buildSourceRecord(input: RecordInput): SourceRecord {
  const parsed = (input.authors ?? []).map((a) => parseAuthorName(a.name)).filter((p) => p.author.surname);
  const nonEmpty = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
  return {
    doi: normalizeDoi(input.doi),
    title: nonEmpty(input.title),
    authors: parsed.map((p) => p.author),
    year: input.year ?? null,
    venue: nonEmpty(input.venue),
    publisher: nonEmpty(input.publisher),
    volume: nonEmpty(input.volume),
    issue: nonEmpty(input.issue),
    pages: nonEmpty(input.pages),
    url: nonEmpty(input.url),
    type: input.type ?? null,
    corporateAuthor: parsed.length > 0 && parsed.every((p) => p.corporate),
    textDepth: input.fullText ? "full-text" : "abstract-only",
  };
}

/** Fields a usable reference needs and the record lacks, in a fixed order. */
export function missingFields(r: SourceRecord): string[] {
  const out: string[] = [];
  if (!r.title) out.push("title");
  if (!r.authors.length) out.push("authors");
  if (r.year == null) out.push("year");
  const needsContainer = r.type !== "web-page" && r.type !== "law" && r.type !== "patent";
  if (needsContainer && !r.venue && !r.publisher) out.push("journal or publisher");
  if ((r.type === "web-page") && !r.url) out.push("url");
  return out;
}

const PREPRINT_VENUE = /\b(arxiv|biorxiv|medrxiv|ssrn|preprints?|research square|techrxiv|chemrxiv|osf)\b/i;
const PREPRINT_DOI = /^10\.(48550|1101|31219|2139|21203|26434|31234)\//;

export function isPreprint(r: Pick<SourceRecord, "venue" | "doi">): boolean {
  return Boolean((r.venue && PREPRINT_VENUE.test(r.venue)) || (r.doi && PREPRINT_DOI.test(r.doi)));
}

export type DuplicateVerdict = "same" | "possible" | "different";

const surname0 = (r: SourceRecord) => r.authors[0]?.surname.toLowerCase().replace(/[^a-z]/g, "") ?? "";

/**
 * Whether two records are the same work. "same": same DOI; same normalised title, year and first-author surname;
 * or a title match of 0.9 or more with the same first-author surname (a preprint and its published copy).
 * "possible": a close title (0.8 or more) with a different or unknown author or year; never merged.
 */
export function compareRecords(a: SourceRecord, b: SourceRecord): DuplicateVerdict {
  if (a.doi && b.doi) return a.doi === b.doi ? "same" : titleOnlyVerdict(a, b, false);
  return titleOnlyVerdict(a, b, true);
}

function titleOnlyVerdict(a: SourceRecord, b: SourceRecord, allowYearRule: boolean): DuplicateVerdict {
  const na = normalizeTitle(a.title);
  const nb = normalizeTitle(b.title);
  if (!na || !nb) return "different";
  const sameSurname = Boolean(surname0(a)) && surname0(a) === surname0(b);
  if (allowYearRule && na === nb && a.year != null && a.year === b.year && sameSurname) return "same";
  const sim = titleSimilarity(a.title, b.title);
  if (sim >= 0.9 && sameSurname) return "same";
  return sim >= 0.8 ? "possible" : "different";
}

/** Which of two records of the same work to keep: the published version, else the more complete one. */
export function preferredRecord(a: SourceRecord, b: SourceRecord): "a" | "b" {
  const pa = isPreprint(a);
  const pb = isPreprint(b);
  if (pa !== pb) return pa ? "b" : "a";
  return missingFields(b).length < missingFields(a).length ? "b" : "a";
}

/** The preferred record with every empty field filled from the other; never overwrites a known value. */
export function mergeRecords(a: SourceRecord, b: SourceRecord): SourceRecord {
  const [keep, other] = preferredRecord(a, b) === "a" ? [a, b] : [b, a];
  return {
    doi: keep.doi ?? other.doi,
    title: keep.title ?? other.title,
    authors: keep.authors.length ? keep.authors : other.authors,
    year: keep.year ?? other.year,
    venue: keep.venue ?? other.venue,
    publisher: keep.publisher ?? other.publisher,
    volume: keep.volume ?? other.volume,
    issue: keep.issue ?? other.issue,
    pages: keep.pages ?? other.pages,
    url: keep.url ?? other.url,
    type: keep.type ?? other.type,
    corporateAuthor: keep.authors.length ? keep.corporateAuthor : other.corporateAuthor,
    textDepth: keep.textDepth === "full-text" || other.textDepth === "full-text" ? "full-text" : "abstract-only",
  };
}

// ---- chunks ----

/** Text with case, punctuation and spacing removed, for comparing chunks. */
export function normalizeChunkText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function chunkTextHash(text: string): string {
  return createHash("sha1").update(normalizeChunkText(text)).digest("hex");
}

function shingles(text: string, n = 5): Set<string> {
  const words = normalizeChunkText(text).split(" ").filter(Boolean);
  const out = new Set<string>();
  if (words.length <= n) {
    out.add(words.join(" "));
    return out;
  }
  for (let i = 0; i <= words.length - n; i++) out.add(words.slice(i, i + n).join(" "));
  return out;
}

export function nearDuplicate(a: string, b: string, threshold = 0.9): boolean {
  const sa = shingles(a);
  const sb = shingles(b);
  let shared = 0;
  for (const s of sa) if (sb.has(s)) shared++;
  const union = sa.size + sb.size - shared;
  return union > 0 && shared / union >= threshold;
}

/** Keeps the first of any identical or near-identical chunks, preserving order. */
export function dedupeChunks<T extends { text: string }>(chunks: T[], threshold = 0.9): T[] {
  const kept: T[] = [];
  const hashes = new Set<string>();
  for (const c of chunks) {
    const h = chunkTextHash(c.text);
    if (hashes.has(h)) continue;
    if (kept.some((k) => nearDuplicate(k.text, c.text, threshold))) continue;
    hashes.add(h);
    kept.push(c);
  }
  return kept;
}

/** Identity of an uploaded file's content, so the same paper under two file names is one source. */
export function contentFingerprint(text: string): string {
  return createHash("sha1").update(normalizeChunkText(text).slice(0, 20_000)).digest("hex");
}

// ---- Paper rows ----

/** The `Paper` columns a record is built from. */
export type PaperRow = {
  id: string;
  title: string;
  authors: unknown;
  year: number | null;
  venue: string | null;
  doi: string | null;
  landingUrl: string | null;
  publisher?: string | null;
  volume?: string | null;
  issue?: string | null;
  pages?: string | null;
  sourceType?: string | null;
  corporateAuthor?: boolean;
  abstract?: string | null;
  isOpenAccess?: boolean;
  oaPdfUrl?: string | null;
};

export function authorNames(value: unknown): { name: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((a) => (typeof a === "string" ? a : a && typeof a === "object" && "name" in a ? (a as { name: unknown }).name : null))
    .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
    .map((name) => ({ name: name.trim() }));
}

export function recordOfPaper(row: PaperRow, fullText = false): SourceRecord {
  return buildSourceRecord({
    doi: row.doi,
    title: row.title,
    authors: authorNames(row.authors),
    year: row.year,
    venue: row.venue,
    publisher: row.publisher,
    volume: row.volume,
    issue: row.issue,
    pages: row.pages,
    url: row.landingUrl,
    type: (SOURCE_TYPES as readonly string[]).includes(row.sourceType ?? "") ? (row.sourceType as SourceType) : null,
    fullText,
  });
}

export type CollapsedPapers<T> = {
  /** One row per work, in the order first met; a kept row has its empty fields filled from its duplicates. */
  papers: T[];
  /** Dropped paper id to the id of the row kept in its place. */
  merged: Map<string, string>;
  /** Pairs that look alike but were not merged (unsure). */
  possible: [string, string][];
};

/**
 * Collapses rows that are the same work (see `compareRecords`) into one, preferring the published version and
 * filling its empty fields from the others. Rows are never deleted: callers use the result for one prompt.
 */
export function collapseDuplicatePapers<T extends PaperRow>(rows: T[]): CollapsedPapers<T> {
  const groups: { row: T; rec: SourceRecord; members: string[] }[] = [];
  const possible: [string, string][] = [];
  for (const row of rows) {
    const rec = recordOfPaper(row);
    const hit = groups.find((g) => compareRecords(g.rec, rec) === "same");
    if (!hit) {
      for (const g of groups) if (compareRecords(g.rec, rec) === "possible") possible.push([g.row.id, row.id]);
      groups.push({ row, rec, members: [row.id] });
      continue;
    }
    const keepNew = preferredRecord(hit.rec, rec) === "b";
    const merged = mergeRecords(hit.rec, rec);
    const winner = keepNew ? row : hit.row;
    hit.row = { ...winner, doi: merged.doi, venue: merged.venue, year: merged.year, landingUrl: merged.url, publisher: merged.publisher, volume: merged.volume, issue: merged.issue, pages: merged.pages };
    hit.rec = merged;
    hit.members.push(row.id);
  }
  const mergedMap = new Map<string, string>();
  for (const g of groups) for (const id of g.members) if (id !== g.row.id) mergedMap.set(id, g.row.id);
  return { papers: groups.map((g) => g.row), merged: mergedMap, possible };
}
