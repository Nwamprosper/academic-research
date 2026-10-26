/**
 * Reference entries rendered by code from a source record, per source type. Only fields the record holds are
 * printed; nothing is invented (an unknown town, edition or editor is left out). Pure.
 *
 * `unizikReference` follows the Unizik harmonized format (author, year, title in Title Case, container, volume,
 * pages, DOI link). The default style for other schools stays in `ai/citations.ts` / `ai/citation-styles.ts`.
 */
import { splitName, type ReferenceParts } from "@/lib/ai/citations";

export type ReferenceSource = {
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  publisher?: string | null;
  volume?: string | null;
  issue?: string | null;
  pages?: string | null;
  doi: string | null;
  landingUrl: string | null;
  sourceType?: string | null;
  corporateAuthor?: boolean;
};

const SMALL = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "nor", "of", "on", "or", "per", "the", "to", "via", "vs", "with"]);

/** Title Case for a title: small words stay lower case (except first and after a colon); words with their own capitals are kept. */
export function toTitleCase(title: string): string {
  const words = title.replace(/\s+/g, " ").trim().split(" ");
  let afterColon = true;
  return words
    .map((w, i) => {
      const first = i === 0 || afterColon;
      afterColon = /[:?]$/.test(w);
      if (/[A-Z].*[A-Z]|\d/.test(w.slice(1)) || /^[A-Z]{2,}$/.test(w)) return w;
      const lower = w.toLowerCase();
      if (!first && SMALL.has(lower)) return lower;
      return lower.replace(/(^|[-(‘"'])([a-z])/g, (_m, p: string, c: string) => `${p}${c.toUpperCase()}`);
    })
    .join(" ");
}

function authorsText(source: ReferenceSource): string {
  if (!source.authors.length) return "Anonymous";
  if (source.corporateAuthor) return source.authors[0].name.trim();
  const names = source.authors.map((a) => {
    const { surname, initials } = splitName(a.name);
    return initials ? `${surname}, ${initials}` : surname;
  });
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const endWithStop = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);

/** First and last page as written ("12-25", "12–25") into "12–25"; a single page is kept. */
function pageRange(pages: string): string {
  return pages.replace(/\s*[-–—]\s*/, "–");
}

function containerLine(source: ReferenceSource): string {
  const volume = source.volume ? `${source.volume}${source.issue ? `(${source.issue})` : ""}` : "";
  const pages = source.pages ? pageRange(source.pages) : "";
  const detail = [volume, pages].filter(Boolean).join(": ");
  return [source.venue ? toTitleCase(source.venue) : "", detail].filter(Boolean).join(", ");
}

/**
 * Unizik reference. `yearLabel` is the year with its a/b/c suffix ("2023b"); `accessed` is printed for web pages
 * only when given (the day the student accessed the page is not otherwise known).
 */
export function unizikReference(source: ReferenceSource, yearLabel: string, accessed?: string): ReferenceParts {
  const type = source.sourceType ?? "journal-article";
  const head = `${authorsText(source)} (${yearLabel}).`;
  const title = endWithStop(toTitleCase(source.title.replace(/[.]$/, "")));
  const doi = source.doi ? ` https://doi.org/${source.doi}` : "";

  if (type === "book" || type === "report") {
    const publisher = source.publisher ? ` ${endWithStop(source.publisher)}` : source.venue ? ` ${endWithStop(source.venue)}` : "";
    return { lead: `${head} ${title}${publisher}`, venue: null, tail: doi };
  }
  if (type === "chapter") {
    const book = source.venue ? ` In: ${endWithStop(toTitleCase(source.venue))}` : "";
    const publisher = source.publisher ? ` ${endWithStop(source.publisher)}` : "";
    const pages = source.pages ? ` pp. ${pageRange(source.pages)}.` : "";
    return { lead: `${head} ${title}${book}${publisher}${pages}`, venue: null, tail: doi };
  }
  if (type === "web-page") {
    const container = containerLine(source);
    const url = source.landingUrl ? ` ${source.landingUrl}` : "";
    const when = accessed ? ` Accessed ${accessed}.` : "";
    return { lead: `${head} ${title}${container ? ` ${endWithStop(container)}` : ""}`, venue: null, tail: `${doi || url}${when}` };
  }
  // Journal article, newspaper, law, patent and anything else: author, year, title, source, volume(issue), pages.
  const container = containerLine(source);
  return { lead: `${head} ${title}${container ? ` ${endWithStop(container)}` : ""}`, venue: null, tail: doi };
}

/** Key to sort a reference list: first author's surname, then year, then title. */
export function referenceSortKey(source: ReferenceSource): string {
  const who = source.authors.length ? (source.corporateAuthor ? source.authors[0].name : splitName(source.authors[0].name).surname) : "Anonymous";
  return `${who.toLowerCase()}|${source.year ?? 9999}|${source.title.toLowerCase()}`;
}
