/**
 * Plain-language search filters: "open-access reviews from Ghana since 2018, in French" becomes the same
 * filters the panel sets by hand. Deterministic and local (no model call); anything it does not recognise
 * is left alone, and the panel shows what was understood before the search runs.
 */
import { COUNTRIES, type ContinentId } from "./countries";
import { currentYear, EMPTY_FILTERS, filterChips, LANGUAGES, MIN_YEAR, presetYearFrom, type SearchFilters } from "./filters";
import { NIGERIA_STATES, NIGERIA_ZONES } from "./nigeria";

export const MAX_DESCRIPTION_LENGTH = 300;

type Rule<T> = { re: RegExp; value: T };

const words = (list: string) => `\\b(?:${list})\\b`;
const rule = <T,>(list: string, value: T): Rule<T> => ({ re: new RegExp(words(list), "i"), value });

const TYPE_RULES: Rule<string>[] = [
  rule("systematic reviews?|literature reviews?|meta[- ]analys[ie]s|reviews?", "review"),
  rule("book chapters?|chapters? in books?", "book-chapter"),
  rule("books?|monographs?", "book"),
  rule("preprints?", "preprint"),
  rule("theses|thesis|dissertations?", "dissertation"),
  rule("conference papers?|conference proceedings|proceedings", "conference-paper"),
  rule("journal articles?|research articles?", "article"),
  rule("technical reports?|reports|grey literature|gray literature", "report"),
  rule("datasets?|data sets?", "dataset"),
];

const FIELD_RULES: Rule<string>[] = [
  rule("chemical engineering", "15"),
  rule("computer science|computing|software engineering|information technology", "17"),
  rule("environmental science|environmental studies", "23"),
  rule("materials science", "25"),
  rule("earth sciences?|geology|geoscience", "19"),
  rule("medicine|medical|clinical", "27"),
  rule("nursing|midwifery", "29"),
  rule("dentistry|dental", "35"),
  rule("veterinary", "34"),
  rule("public health|health professions", "36"),
  rule("psychology", "32"),
  rule("economics|econometrics|finance|banking", "20"),
  rule("business|management|accounting|marketing", "14"),
  rule("engineering", "22"),
  rule("chemistry", "16"),
  rule("physics|astronomy", "31"),
  rule("mathematics|maths|statistics", "26"),
  rule("energy", "21"),
  rule("agriculture|agricultural|agronomy|biology|biological sciences", "11"),
  rule("biochemistry|genetics|molecular biology", "13"),
  rule("neuroscience", "28"),
  rule("pharmacy|pharmacology|pharmaceutical|toxicology", "30"),
  rule("immunology|microbiology", "24"),
  rule("social sciences?|sociology|education|political science|law|criminology", "33"),
  rule("arts|humanities|history|philosophy|linguistics|literature studies", "12"),
];

const CONTINENT_RULES: Rule<ContinentId>[] = [
  rule("north america|north american", "north_america"),
  rule("south america|south american|latin america|latin american", "south_america"),
  { re: /(?<!\b(?:south|central) )\bafrican?\b/i, value: "africa" },
  rule("asia|asian", "asia"),
  rule("europe|european", "europe"),
  rule("oceania|australasia", "oceania"),
];

/** Common names and adjectives the ISO list does not use. Longer names are matched before shorter ones. */
const COUNTRY_ALIASES: Record<string, string> = {
  "democratic republic of the congo": "CD",
  "dr congo": "CD",
  drc: "CD",
  "republic of the congo": "CG",
  "ivory coast": "CI",
  "south korea": "KR",
  "north korea": "KP",
  "united kingdom": "GB",
  britain: "GB",
  "great britain": "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  british: "GB",
  "united states of america": "US",
  "united states": "US",
  american: "US",
  russia: "RU",
  vietnam: "VN",
  laos: "LA",
  turkey: "TR",
  syria: "SY",
  "czech republic": "CZ",
  nigerian: "NG",
  ghanaian: "GH",
  kenyan: "KE",
  "south african": "ZA",
  egyptian: "EG",
  ethiopian: "ET",
  ugandan: "UG",
  tanzanian: "TZ",
  cameroonian: "CM",
  rwandan: "RW",
  zambian: "ZM",
  zimbabwean: "ZW",
  malawian: "MW",
  senegalese: "SN",
  indian: "IN",
  canadian: "CA",
  australian: "AU",
};

/** Nigerian states that are also everyday words or other places: only "<name> State" counts. */
const STATE_NEEDS_SUFFIX = new Set(["Niger", "Delta", "Plateau", "Rivers", "Benue"]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const COUNTRY_RULES: Rule<string>[] = [
  ...Object.entries(COUNTRY_ALIASES).map(([name, code]) => ({ name, code })),
  ...COUNTRIES.filter((c) => c.continent !== "antarctica").map((c) => ({ name: c.name.toLowerCase(), code: c.code })),
]
  .sort((a, b) => b.name.length - a.name.length)
  .map(({ name, code }) => ({ re: new RegExp(`(?<![\\w-])${escape(name)}(?![\\w-])`, "i"), value: code }));

const STATE_RULES: Rule<string>[] = NIGERIA_STATES.map((s) => {
  if (s === "FCT") return { re: /\b(?:fct|abuja|federal capital territory)\b/i, value: s };
  const name = escape(s.toLowerCase());
  return { re: new RegExp(STATE_NEEDS_SUFFIX.has(s) ? `\\b${name} state\\b` : `\\b${name}(?: state)?\\b`, "i"), value: s };
});

/** Only used when the description mentions Nigeria: "south-west England" is not a Nigerian zone. */
const ZONE_RULES: Rule<string>[] = NIGERIA_ZONES.map((z) => {
  const [a, b] = z.label.toLowerCase().split("-");
  return { re: new RegExp(`\\b${a}[- ]${b}\\b(?: geopolitical)?(?: zone| region)?`, "i"), value: z.id };
});
const MENTIONS_NIGERIA = /\bnigeri(?:a|an|ans)\b|\bgeopolitical zones?\b/i;

const LANGUAGE_RULES: Rule<string>[] = LANGUAGES.map((l) => ({
  re: new RegExp(`\\b(?:in|written in|published in) ${l.label.toLowerCase()}\\b|\\b${l.label.toLowerCase()}[- ]language\\b`, "i"),
  value: l.id,
}));

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20 };

/** Finds each rule once, removing the matched text so shorter names inside it ("Niger" in "Niger State") do not match again. */
function take<T>(text: { value: string }, rules: Rule<T>[]): T[] {
  const found: T[] = [];
  for (const r of rules) {
    const m = r.re.exec(text.value);
    if (!m) continue;
    text.value = text.value.slice(0, m.index) + " ".repeat(m[0].length) + text.value.slice(m.index + m[0].length);
    if (!found.includes(r.value)) found.push(r.value);
  }
  return found;
}

const validYear = (y: number) => y >= MIN_YEAR && y <= currentYear() + 1;

function years(text: { value: string }): Pick<SearchFilters, "yearFrom" | "yearTo"> {
  const t = text.value;
  let m = /\b(?:between|from)\s+(\d{4})\s+(?:and|to|until)\s+(\d{4})\b/i.exec(t) ?? /\b(\d{4})\s*(?:-|–|to)\s*(\d{4})\b/.exec(t);
  if (m && validYear(+m[1]) && validYear(+m[2])) return { yearFrom: Math.min(+m[1], +m[2]), yearTo: Math.max(+m[1], +m[2]) };
  m = /\b(?:last|past)\s+(\d{1,2}|[a-z]+)\s+years?\b/i.exec(t);
  if (m) {
    const n = /^\d+$/.test(m[1]) ? +m[1] : NUMBER_WORDS[m[1].toLowerCase()];
    if (n && n <= 50) return { yearFrom: presetYearFrom(n), yearTo: null };
  }
  if (/\bthis year\b/i.test(t)) return { yearFrom: currentYear(), yearTo: null };
  const out: Pick<SearchFilters, "yearFrom" | "yearTo"> = { yearFrom: null, yearTo: null };
  m = /\b(since|after|from|starting(?: in| from)?)\s+(\d{4})\b/i.exec(t);
  if (m && validYear(+m[2])) out.yearFrom = /^after$/i.test(m[1]) ? +m[2] + 1 : +m[2];
  m = /\b(before|until|up to|prior to|no later than)\s+(\d{4})\b/i.exec(t);
  if (m && validYear(+m[2])) out.yearTo = /^(?:before|prior to)$/i.test(m[1]) ? +m[2] - 1 : +m[2];
  if (!out.yearFrom && !out.yearTo) {
    m = /\b(?:in|from|published in)\s+(\d{4})\b/i.exec(t);
    if (m && validYear(+m[1])) return { yearFrom: +m[1], yearTo: +m[1] };
  }
  return out;
}

function minCitations(t: string): number | null {
  let m = /\b(?:at least|minimum(?: of)?|min\.?)\s+(\d{1,6})\s+citations?\b/i.exec(t) ?? /\bcited\s+(?:at least\s+)?(\d{1,6})\+?\s+times\b/i.exec(t) ?? /\b(\d{1,6})\+\s+citations?\b/i.exec(t);
  if (m) return +m[1] || null;
  m = /\b(?:more than|over)\s+(\d{1,6})\s+citations?\b/i.exec(t);
  return m ? +m[1] + 1 : null;
}

/** The filters described in `description` (only what it names; everything else stays empty). */
export function describedFilters(description: string): SearchFilters {
  const text = { value: description.slice(0, MAX_DESCRIPTION_LENGTH).replace(/\s+/g, " ") };
  const f: SearchFilters = { ...EMPTY_FILTERS };
  Object.assign(f, years(text));
  f.minCitations = minCitations(text.value);
  if (/\b(?:open[- ]access|free (?:full[- ])?text|free to read)\b/i.test(text.value)) f.openAccessOnly = true;
  if (/\b(?:most[- ]cited|highly[- ]cited|top[- ]cited|most influential)\b/i.test(text.value)) f.sort = "most-cited";
  else if (/\b(?:newest|latest|most recent|recent first)\b/i.test(text.value)) f.sort = "newest";
  f.languages = take(text, LANGUAGE_RULES);
  f.nigeriaZones = MENTIONS_NIGERIA.test(description) ? take(text, ZONE_RULES) : [];
  f.nigeriaStates = take(text, STATE_RULES);
  f.continents = take(text, CONTINENT_RULES);
  f.countries = take(text, COUNTRY_RULES);
  if (/(?<![\w-])USA?(?![\w-])/.test(description) && !f.countries.includes("US")) f.countries.push("US");
  if (/(?<![\w-])UK(?![\w-])/.test(description) && !f.countries.includes("GB")) f.countries.push("GB");
  f.types = take(text, TYPE_RULES);
  f.fields = take(text, FIELD_RULES);
  return f;
}

/**
 * `current` with the described filters added: lists are merged, and a described year range, sort, citation
 * minimum or open-access choice replaces the current one. `understood` names what was recognised.
 */
export function applyDescription(current: SearchFilters, description: string): { filters: SearchFilters; understood: string[] } {
  const found = describedFilters(description);
  const union = <T,>(a: T[], b: T[]) => Array.from(new Set([...a, ...b]));
  const hasYears = Boolean(found.yearFrom || found.yearTo);
  const filters: SearchFilters = {
    ...current,
    yearFrom: hasYears ? found.yearFrom : current.yearFrom,
    yearTo: hasYears ? found.yearTo : current.yearTo,
    openAccessOnly: current.openAccessOnly || found.openAccessOnly,
    sort: found.sort !== "relevance" ? found.sort : current.sort,
    minCitations: found.minCitations ?? current.minCitations,
    continents: union(current.continents, found.continents),
    countries: union(current.countries, found.countries),
    nigeriaZones: union(current.nigeriaZones, found.nigeriaZones),
    nigeriaStates: union(current.nigeriaStates, found.nigeriaStates),
    types: union(current.types, found.types),
    languages: union(current.languages, found.languages),
    fields: union(current.fields, found.fields),
  };
  return { filters, understood: filterChips(found).map((c) => c.label) };
}
