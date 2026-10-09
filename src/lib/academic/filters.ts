import { z } from "zod";
import { CONTINENTS, continentLabel, countryName, isCountryCode, type ContinentId } from "./countries";
import { expandNigeriaSelection, NIGERIA_STATES, NIGERIA_ZONES, stateLabel, zoneLabel } from "./nigeria";

/** Optional search filters. Shared by the filter panel (client) and the OpenAlex query (server). */

export const SORT_OPTIONS = [
  { id: "relevance", label: "Relevance" },
  { id: "newest", label: "Newest" },
  { id: "most-cited", label: "Most cited" },
] as const;
export type SortId = (typeof SORT_OPTIONS)[number]["id"];

/** OpenAlex `type` values. */
export const DOCUMENT_TYPES = [
  { id: "article", label: "Journal article" },
  { id: "review", label: "Review" },
  { id: "book-chapter", label: "Book chapter" },
  { id: "book", label: "Book" },
  { id: "preprint", label: "Preprint" },
  { id: "dissertation", label: "Dissertation or thesis" },
  { id: "conference-paper", label: "Conference paper" },
  { id: "report", label: "Report" },
  { id: "dataset", label: "Dataset" },
] as const;

/** OpenAlex `language` values (ISO 639-1). */
export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "fr", label: "French" },
  { id: "es", label: "Spanish" },
  { id: "pt", label: "Portuguese" },
  { id: "ar", label: "Arabic" },
  { id: "de", label: "German" },
  { id: "zh", label: "Chinese" },
  { id: "ru", label: "Russian" },
  { id: "id", label: "Indonesian" },
  { id: "tr", label: "Turkish" },
  { id: "it", label: "Italian" },
  { id: "ja", label: "Japanese" },
  { id: "ko", label: "Korean" },
  { id: "sw", label: "Swahili" },
] as const;

/** OpenAlex fields (`primary_topic.field.id:fields/<id>`), grouped by their domain. */
export const FIELD_GROUPS = [
  {
    domain: "Social Sciences",
    fields: [
      { id: "33", label: "Social Sciences" },
      { id: "12", label: "Arts and Humanities" },
      { id: "14", label: "Business, Management and Accounting" },
      { id: "18", label: "Decision Sciences" },
      { id: "20", label: "Economics, Econometrics and Finance" },
      { id: "32", label: "Psychology" },
    ],
  },
  {
    domain: "Health Sciences",
    fields: [
      { id: "27", label: "Medicine" },
      { id: "29", label: "Nursing" },
      { id: "36", label: "Health Professions" },
      { id: "35", label: "Dentistry" },
      { id: "34", label: "Veterinary" },
    ],
  },
  {
    domain: "Life Sciences",
    fields: [
      { id: "11", label: "Agricultural and Biological Sciences" },
      { id: "13", label: "Biochemistry, Genetics and Molecular Biology" },
      { id: "24", label: "Immunology and Microbiology" },
      { id: "28", label: "Neuroscience" },
      { id: "30", label: "Pharmacology, Toxicology and Pharmaceutics" },
    ],
  },
  {
    domain: "Physical Sciences",
    fields: [
      { id: "17", label: "Computer Science" },
      { id: "22", label: "Engineering" },
      { id: "15", label: "Chemical Engineering" },
      { id: "16", label: "Chemistry" },
      { id: "19", label: "Earth and Planetary Sciences" },
      { id: "21", label: "Energy" },
      { id: "23", label: "Environmental Science" },
      { id: "25", label: "Materials Science" },
      { id: "26", label: "Mathematics" },
      { id: "31", label: "Physics and Astronomy" },
    ],
  },
] as const;

const FIELD_IDS: string[] = FIELD_GROUPS.flatMap((g) => g.fields.map((f) => f.id));
const TYPE_IDS: string[] = DOCUMENT_TYPES.map((t) => t.id);
const LANGUAGE_IDS: string[] = LANGUAGES.map((l) => l.id);
const CONTINENT_IDS: string[] = CONTINENTS.map((c) => c.id);
const ZONE_IDS: string[] = NIGERIA_ZONES.map((z) => z.id);

export const YEAR_PRESETS = [1, 5, 10] as const;

export const MIN_YEAR = 1800;

export type SearchFilters = {
  yearFrom: number | null;
  yearTo: number | null;
  openAccessOnly: boolean;
  sort: SortId;
  continents: ContinentId[];
  countries: string[];
  nigeriaZones: string[];
  nigeriaStates: string[];
  /** Regions or cities outside Nigeria, as "<country code>:<name>" (e.g. "GH:Ashanti"). */
  regions: string[];
  /** Approximate: place names that must appear in the title or abstract. */
  studyLocation: string;
  types: string[];
  languages: string[];
  fields: string[];
  minCitations: number | null;
};

export const EMPTY_FILTERS: SearchFilters = {
  yearFrom: null,
  yearTo: null,
  openAccessOnly: false,
  sort: "relevance",
  continents: [],
  countries: [],
  nigeriaZones: [],
  nigeriaStates: [],
  regions: [],
  studyLocation: "",
  types: [],
  languages: [],
  fields: [],
  minCitations: null,
};

export function currentYear() {
  return new Date().getFullYear();
}

export function presetYearFrom(years: number) {
  return currentYear() - years + 1;
}

/** The preset matching the year range, if any ("last 5 years" = the current year and the 4 before it). */
export function activeYearPreset(f: Pick<SearchFilters, "yearFrom" | "yearTo">) {
  if (!f.yearFrom || (f.yearTo && f.yearTo !== currentYear())) return null;
  return YEAR_PRESETS.find((years) => presetYearFrom(years) === f.yearFrom) ?? null;
}

export const MAX_REGIONS = 10;
export const MAX_REGION_NAME = 60;

/** "GH:Ashanti" for a region or city in a country other than Nigeria (Nigeria has its own states). */
export function regionKey(country: string, name: string) {
  return `${country.toUpperCase()}:${name.replace(/[|:,"]/g, " ").replace(/\s+/g, " ").trim()}`;
}

export function parseRegionKey(key: string): { country: string; name: string } | null {
  const m = /^([A-Za-z]{2}):(.+)$/.exec(key.trim());
  if (!m) return null;
  const country = m[1].toUpperCase();
  const name = m[2].replace(/[|:,"]/g, " ").replace(/\s+/g, " ").trim();
  if (!isCountryCode(country) || country === "NG" || !name || name.length > MAX_REGION_NAME) return null;
  return { country, name };
}

const year = z.number().int().min(MIN_YEAR).max(2100).nullable();
const subset = (allowed: string[]) =>
  z.array(z.string()).transform((list) => Array.from(new Set(list.filter((v) => allowed.includes(v)))));

/** Lenient: unknown values are dropped, so stored filters from older versions still load. */
export const searchFiltersSchema = z.object({
  yearFrom: year.catch(null),
  yearTo: year.catch(null),
  openAccessOnly: z.boolean().catch(false),
  sort: z.enum(SORT_OPTIONS.map((s) => s.id) as [SortId, ...SortId[]]).catch("relevance"),
  continents: subset(CONTINENT_IDS).catch([]),
  countries: z
    .array(z.string())
    .transform((list) => Array.from(new Set(list.map((c) => c.toUpperCase()).filter(isCountryCode))))
    .catch([]),
  nigeriaZones: subset(ZONE_IDS).catch([]),
  nigeriaStates: subset(NIGERIA_STATES).catch([]),
  regions: z
    .array(z.string())
    .transform((list) =>
      Array.from(new Set(list.flatMap((key) => {
        const parsed = parseRegionKey(key);
        return parsed ? [regionKey(parsed.country, parsed.name)] : [];
      }))).slice(0, MAX_REGIONS),
    )
    .catch([]),
  studyLocation: z
    .string()
    .transform((s) => s.trim().slice(0, 200))
    .catch(""),
  types: subset(TYPE_IDS).catch([]),
  languages: subset(LANGUAGE_IDS).catch([]),
  fields: subset(FIELD_IDS).catch([]),
  minCitations: z.number().int().min(0).max(1_000_000).nullable().catch(null),
});

export function parseFilters(raw: unknown): SearchFilters {
  const parsed = searchFiltersSchema.safeParse({ ...EMPTY_FILTERS, ...(raw && typeof raw === "object" ? raw : {}) });
  return parsed.success ? (parsed.data as SearchFilters) : { ...EMPTY_FILTERS };
}

/** Filters of a stored search. Searches saved before the `filters` column only have the year/open-access columns. */
export function storedSearchFilters(search: {
  filters: unknown;
  yearFrom: number | null;
  yearTo: number | null;
  openAccessOnly: boolean;
}): SearchFilters {
  if (search.filters) return parseFilters(search.filters);
  return { ...EMPTY_FILTERS, yearFrom: search.yearFrom, yearTo: search.yearTo, openAccessOnly: search.openAccessOnly };
}

export function hasFilters(f: SearchFilters) {
  return filterChips(f).length > 0;
}

/** Place names from the study-location text: comma- or semicolon-separated. */
export function studyLocationPlaces(text: string) {
  return text
    .split(/[,;]/)
    .map((p) => p.replace(/[|:"]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 10);
}

export function nigeriaStatesFor(f: SearchFilters) {
  return expandNigeriaSelection(f.nigeriaZones, f.nigeriaStates);
}

export type FilterChip = { key: string; label: string; without: SearchFilters };

const labelOf = <T extends { id: string; label: string }>(list: readonly T[], id: string) =>
  list.find((item) => item.id === id)?.label ?? id;

export function fieldLabel(id: string) {
  for (const group of FIELD_GROUPS) {
    const field = group.fields.find((f) => f.id === id);
    if (field) return field.label;
  }
  return id;
}

export function yearRangeLabel(f: Pick<SearchFilters, "yearFrom" | "yearTo">) {
  const preset = activeYearPreset(f);
  if (preset) return preset === 1 ? "This year" : `Last ${preset} years`;
  if (f.yearFrom && f.yearTo) return f.yearFrom === f.yearTo ? `${f.yearFrom}` : `${f.yearFrom}–${f.yearTo}`;
  if (f.yearFrom) return `From ${f.yearFrom}`;
  if (f.yearTo) return `Up to ${f.yearTo}`;
  return null;
}

/** One removable chip per applied value; `without` is the filter set with that value removed. */
export function filterChips(f: SearchFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  const drop = <K extends keyof SearchFilters>(key: K, value: string) =>
    ({ ...f, [key]: (f[key] as string[]).filter((v) => v !== value) }) as SearchFilters;

  const years = yearRangeLabel(f);
  if (years) chips.push({ key: "years", label: years, without: { ...f, yearFrom: null, yearTo: null } });
  for (const c of f.continents) chips.push({ key: `continent:${c}`, label: continentLabel(c), without: drop("continents", c) });
  for (const c of f.countries) chips.push({ key: `country:${c}`, label: countryName(c), without: drop("countries", c) });
  for (const z of f.nigeriaZones) {
    chips.push({ key: `zone:${z}`, label: `${zoneLabel(z)} Nigeria`, without: drop("nigeriaZones", z) });
  }
  for (const s of f.nigeriaStates) chips.push({ key: `state:${s}`, label: stateLabel(s), without: drop("nigeriaStates", s) });
  for (const r of f.regions) {
    const parsed = parseRegionKey(r);
    if (parsed) chips.push({ key: `region:${r}`, label: `${parsed.name}, ${countryName(parsed.country)}`, without: drop("regions", r) });
  }
  if (f.studyLocation) {
    chips.push({ key: "study", label: `Mentions: ${f.studyLocation}`, without: { ...f, studyLocation: "" } });
  }
  for (const t of f.types) chips.push({ key: `type:${t}`, label: labelOf(DOCUMENT_TYPES, t), without: drop("types", t) });
  for (const l of f.languages) chips.push({ key: `lang:${l}`, label: labelOf(LANGUAGES, l), without: drop("languages", l) });
  for (const id of f.fields) chips.push({ key: `field:${id}`, label: fieldLabel(id), without: drop("fields", id) });
  if (f.minCitations) {
    chips.push({
      key: "citations",
      label: `${f.minCitations.toLocaleString("en-GB")}+ citations`,
      without: { ...f, minCitations: null },
    });
  }
  if (f.openAccessOnly) chips.push({ key: "oa", label: "Open access only", without: { ...f, openAccessOnly: false } });
  if (f.sort !== "relevance") {
    chips.push({ key: "sort", label: `Sorted: ${labelOf(SORT_OPTIONS, f.sort).toLowerCase()}`, without: { ...f, sort: "relevance" } });
  }
  return chips;
}

/** Short one-line summary for search history. */
export function filtersSummary(f: SearchFilters) {
  return filterChips(f)
    .map((c) => c.label)
    .join(" · ");
}
