/**
 * Document-wide in-text labels and reference entries, built by code from source records only. Pure.
 *
 * `labelSources` runs once over the distinct sources cited anywhere in a document, so the a, b, c suffix, the
 * initials added for shared surnames and the first-mention form of a corporate author are decided for the whole
 * document, not per section. The default spec reproduces the labels `buildInTextLabels` has always made
 * ("Smith and Jones, 2021", "Smith et al., 2021", "Anon., n.d.").
 *
 * An italic span is written `*like this*`; renderers turn it into italics (plain text drops the asterisks).
 */
import { splitName } from "@/lib/ai/citations";

export type CitationSpec = {
  id: string;
  /** Between the surnames of two authors. */
  twoAuthorJoin: string;
  /** After the first surname of three or more authors. */
  etAl: string;
  anonymous: string;
  /** Add initials when different first authors share a surname. */
  initialsForSharedSurname: boolean;
  /** Corporate author: full name with abbreviation on first mention, abbreviation after. */
  corporateAbbreviation: boolean;
};

export const DEFAULT_SPEC: CitationSpec = {
  id: "default",
  twoAuthorJoin: "and",
  etAl: "et al.",
  anonymous: "Anon.",
  initialsForSharedSurname: false,
  corporateAbbreviation: false,
};

export const UNIZIK_SPEC: CitationSpec = {
  id: "unizik",
  twoAuthorJoin: "and",
  etAl: "*et al.*",
  anonymous: "Anonymous",
  initialsForSharedSurname: true,
  corporateAbbreviation: true,
};

export type LabelSource = {
  key: string;
  title: string;
  authors: { name: string }[];
  year: number | null;
  /** "law" cites by title; null for unknown. */
  sourceType?: string | null;
  corporateAuthor?: boolean;
};

export type SourceLabel = {
  /** Parenthetical author-year, e.g. "Okafor and Eze, 2021a". */
  inText: string;
  /** Later mentions of a corporate author ("WHO, 2004"); absent when the first form always applies. */
  inTextLater?: string;
};

const COMMON_WORDS = new Set(["of", "the", "and", "for", "on", "in", "de", "la"]);

/** "World Health Organization" gives "WHO"; null when the name is a single word. */
export function abbreviationOf(name: string): string | null {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const letters = words.filter((w) => !COMMON_WORDS.has(w.toLowerCase())).map((w) => w[0]);
  return letters.length >= 2 && letters.every((l) => l === l.toUpperCase()) ? letters.join("") : null;
}

const cleanTitle = (title: string) => title.replace(/\s+/g, " ").trim().replace(/[.]$/, "");

function firstAuthor(source: LabelSource) {
  return source.authors.length ? splitName(source.authors[0].name) : null;
}

/** Author text of an in-text label before the year (no suffix, no initials). */
function baseAuthor(source: LabelSource, spec: CitationSpec, withInitials: boolean): { text: string; later?: string } {
  if (source.sourceType === "law") return { text: cleanTitle(source.title) };
  if (!source.authors.length) return { text: spec.anonymous };
  const names = source.authors.map((a) => splitName(a.name));
  if (source.corporateAuthor) {
    const full = source.authors[0].name.trim();
    const abbr = spec.corporateAbbreviation ? abbreviationOf(full) : null;
    return abbr ? { text: `${full} (${abbr})`, later: abbr } : { text: full };
  }
  const lead = withInitials && names[0].initials ? `${names[0].surname}, ${names[0].initials}` : names[0].surname;
  if (names.length === 1) return { text: lead };
  if (names.length === 2) return { text: `${lead} ${spec.twoAuthorJoin} ${names[1].surname}` };
  return { text: `${lead} ${spec.etAl}` };
}

/**
 * Labels for the distinct cited sources of one document. `sources` should be in the order the reference list
 * will print them (suffixes follow that order, so list and text agree).
 */
export function labelSources(sources: LabelSource[], spec: CitationSpec = DEFAULT_SPEC): Map<string, SourceLabel> {
  const unique = [...new Map(sources.map((s) => [s.key, s])).values()];

  // Different first authors who share a surname get initials.
  const initialsFor = new Set<string>();
  if (spec.initialsForSharedSurname) {
    const bySurname = new Map<string, Set<string>>();
    for (const s of unique) {
      const a = firstAuthor(s);
      if (!a || s.corporateAuthor || s.sourceType === "law") continue;
      const key = a.surname.toLowerCase();
      bySurname.set(key, (bySurname.get(key) ?? new Set()).add(a.initials));
    }
    for (const s of unique) {
      const a = firstAuthor(s);
      if (a && (bySurname.get(a.surname.toLowerCase())?.size ?? 0) > 1) initialsFor.add(s.key);
    }
  }

  const parts = unique.map((s) => ({ s, author: baseAuthor(s, spec, initialsFor.has(s.key)), year: s.year != null ? String(s.year) : "n.d." }));

  // a, b, c: same author text and year, in reference-list order.
  const groups = new Map<string, typeof parts>();
  for (const p of parts) {
    const id = `${p.author.text}|${p.year}`;
    groups.set(id, [...(groups.get(id) ?? []), p]);
  }
  const labels = new Map<string, SourceLabel>();
  for (const group of groups.values()) {
    group.forEach((p, i) => {
      const suffix = group.length > 1 ? String.fromCharCode(97 + (i % 26)) : "";
      const year = `${p.year}${suffix}`;
      labels.set(p.s.key, {
        inText: `${p.author.text}, ${year}`,
        ...(p.author.later ? { inTextLater: `${p.author.later}, ${year}` } : {}),
      });
    });
  }
  return labels;
}

/** "Odibo and Eze, 2023a" as the narrative form "Odibo and Eze (2023a)"; other labels are returned unchanged. */
export function narrativeLabel(inText: string): string {
  const m = /^(.+), ((?:\d{4}|n\.d\.)[a-z]?)$/.exec(inText);
  return m ? `${m[1]} (${m[2]})` : inText;
}

/** Italic spans of a label as segments, so a renderer can set them in italics. */
export function labelSegments(label: string): { text: string; italic: boolean }[] {
  const out: { text: string; italic: boolean }[] = [];
  let last = 0;
  for (const m of label.matchAll(/\*([^*]+)\*/g)) {
    if (m.index! > last) out.push({ text: label.slice(last, m.index), italic: false });
    out.push({ text: m[1], italic: true });
    last = m.index! + m[0].length;
  }
  if (last < label.length) out.push({ text: label.slice(last), italic: false });
  return out;
}

/** The label with italic marks removed. */
export const plainLabel = (label: string) => label.replace(/\*([^*]+)\*/g, "$1");
