import "server-only";
import { NIGERIA_STATES } from "./nigeria";
import { openAlexFetch } from "./openalex-fetch";

/**
 * Sub-national region filters: Nigerian states, and regions or cities in any other country.
 *
 * OpenAlex cannot filter works by state, so the filter resolves institutions instead: every OpenAlex
 * institution with `country_code:NG` is placed in a state from its `geo.region` (e.g. "Enugu State"),
 * or, when that is empty, from its `geo.city` via the table below. Elsewhere, the region or city the
 * user typed is matched against each institution's `geo.region` and `geo.city`. Works are then filtered
 * with `authorships.institutions.lineage:<ids>`, i.e. at least one author is affiliated with an
 * institution in the selected places. Institutions without location data are left out.
 */

/** OpenAlex accepts at most 100 values in one OR filter. */
export const MAX_INSTITUTION_IDS = 100;

const INSTITUTIONS_TTL_SECONDS = 7 * 24 * 60 * 60;

const CITY_TO_STATE: Record<string, string> = {};
const CITIES: Record<string, string[]> = {
  Abia: ["Umuahia", "Aba", "Uturu", "Onuaku Uturu", "Umudike", "Ohafia", "Arochukwu"],
  Adamawa: ["Yola", "Jimeta", "Mubi", "Ganye"],
  "Akwa Ibom": ["Uyo", "Eket", "Ikot Ekpene", "Oron", "Ikot Abasi"],
  Anambra: ["Awka", "Onitsha", "Nnewi", "Uli", "Igbariam", "Ekwulobia"],
  Bauchi: ["Bauchi", "Azare", "Misau"],
  Bayelsa: ["Yenagoa", "Ogbia", "Amassoma", "Wilberforce Island", "Otuoke"],
  Benue: ["Makurdi", "Gboko", "Otukpo", "Katsina-Ala"],
  Borno: ["Maiduguri", "Biu"],
  "Cross River": ["Calabar", "Ogoja", "Ikom", "Obudu"],
  Delta: ["Asaba", "Warri", "Abraka", "Oleh", "Ozoro", "Agbor", "Sapele", "Effurun", "Ughelli", "Oghara", "Kwale"],
  Ebonyi: ["Abakaliki", "Afikpo", "Ndufu-Alike", "Ikwo"],
  Edo: ["Benin City", "Benin", "Auchi", "Ekpoma", "Irrua", "Uromi", "Okada", "Iyamho"],
  Ekiti: ["Ado-Ekiti", "Ado Ekiti", "Ikole-Ekiti", "Ikole", "Oye-Ekiti", "Oye", "Ikere-Ekiti", "Ikere"],
  Enugu: ["Enugu", "Nsukka", "Agbani", "Emene"],
  Gombe: ["Gombe", "Kashere", "Billiri", "Pindiga"],
  Imo: ["Owerri", "Orlu", "Okigwe", "Ihiagwa", "Umuagwo"],
  Jigawa: ["Dutse", "Hadejia", "Kazaure", "Birnin Kudu"],
  Kaduna: ["Kaduna", "Zaria", "Kafanchan", "Samaru"],
  Kano: ["Kano", "Wudil", "Kumbotso", "Gaya"],
  Katsina: ["Katsina", "Funtua", "Dutsin-Ma", "Daura"],
  Kebbi: ["Birnin Kebbi", "Aliero", "Kalgo", "Zuru"],
  Kogi: ["Lokoja", "Anyigba", "Okene", "Idah", "Ankpa", "Kabba", "Dan Kabba Forest Reserve"],
  Kwara: ["Ilorin", "Offa", "Omu-Aran", "Malete", "Oke-Oyi"],
  Lagos: ["Lagos", "Ikeja", "Ikoyi", "Yaba", "Lekki", "Victoria Island", "Akoka", "Surulere", "Ojo", "Epe", "Badagry", "Ikorodu", "Idi-Araba", "Apapa", "Mushin"],
  Nasarawa: ["Lafia", "Keffi", "Nasarawa", "Akwanga", "Karu"],
  Niger: ["Minna", "Lapai", "Bida", "Zungeru", "Kontagora", "Suleja", "New Bussa"],
  Ogun: ["Abeokuta", "Sagamu", "Shagamu", "Ijebu Ode", "Ijebu-Ode", "Ago-Iwoye", "Ota", "Ilishan-Remo", "Ilisan", "Ikenne", "Iperu", "Ayetoro", "Mowe"],
  Ondo: ["Akure", "Ondo", "Owo", "Okitipupa", "Ikare", "Akungba"],
  Osun: ["Osogbo", "Oshogbo", "Ile-Ife", "Ife", "Ede", "Ilesa", "Ilesha", "Ikire", "Ipetumodu", "Iwo", "Ejigbo", "Ila"],
  Oyo: ["Ibadan", "Oyo", "Ogbomoso", "Ogbomosho", "Iseyin", "Saki", "Igboho"],
  Plateau: ["Jos", "Bokkos", "Vom", "Pankshin", "Shendam", "Bukuru"],
  Rivers: ["Port Harcourt", "Bonny", "Choba", "Nkpolu", "Ahoada", "Omoku", "Bori"],
  Sokoto: ["Sokoto"],
  Taraba: ["Jalingo", "Wukari", "Serti", "Gembu", "Takum"],
  Yobe: ["Damaturu", "Potiskum", "Gashua", "Geidam"],
  Zamfara: ["Gusau", "Talata Mafara", "Anka"],
  FCT: ["Abuja", "Garki", "Gwagwalada", "Wuse", "Maitama", "Kuje", "Bwari", "Asokoro"],
};
for (const [state, cities] of Object.entries(CITIES)) {
  for (const city of cities) CITY_TO_STATE[city.toLowerCase()] = state;
}

const STATE_BY_KEY = new Map(NIGERIA_STATES.map((s) => [s.toLowerCase(), s]));

function stateFromRegion(region: string | null | undefined) {
  if (!region) return null;
  const key = region
    .toLowerCase()
    .replace(/\s+state$/, "")
    .replace(/^federal capital territory$/, "fct")
    .trim();
  return STATE_BY_KEY.get(key) ?? null;
}

export function institutionState(geo: { region?: string | null; city?: string | null } | null | undefined) {
  return stateFromRegion(geo?.region) ?? (geo?.city ? CITY_TO_STATE[geo.city.toLowerCase()] ?? null : null);
}

type Geo = { region?: string | null; city?: string | null };
type Institution = { id: string; works: number; geo: Geo };

type InstitutionsResponse = {
  meta?: { count?: number };
  results?: { id: string; works_count?: number; geo?: Geo }[];
};

/** A country's institutions, most published first (the first 1,000, which hold almost all of its papers). */
async function fetchInstitutions(countryCode: string): Promise<Institution[]> {
  const out: Institution[] = [];
  for (let page = 1; page <= 5; page++) {
    const params = new URLSearchParams({
      filter: `country_code:${countryCode}`,
      sort: "works_count:desc",
      "per-page": "200",
      page: String(page),
      select: "id,works_count,geo",
    });
    if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
    if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);
    const response = await openAlexFetch(`https://api.openalex.org/institutions?${params}`, {
      lane: "user",
      next: { revalidate: INSTITUTIONS_TTL_SECONDS },
    });
    if (!response.ok) throw new Error(`OpenAlex institutions returned ${response.status}`);
    const data = (await response.json()) as InstitutionsResponse;
    for (const inst of data.results ?? []) {
      out.push({ id: inst.id.replace(/^https?:\/\/openalex\.org\//, ""), works: inst.works_count ?? 0, geo: inst.geo ?? {} });
    }
    if ((data.results?.length ?? 0) < 200) break;
  }
  return out;
}

export type ResolvedInstitutions = {
  ids: string[];
  /** Institutions found in the selected states before the 100-id cap. */
  matched: number;
};

async function nigeriaMatches(states: string[]): Promise<Institution[]> {
  if (!states.length) return [];
  const wanted = new Set(states);
  return (await fetchInstitutions("NG")).filter((i) => {
    const state = institutionState(i.geo);
    return Boolean(state && wanted.has(state));
  });
}

function capped(matches: Institution[]): ResolvedInstitutions {
  const unique = [...new Map(matches.map((i) => [i.id, i])).values()].sort((a, b) => b.works - a.works);
  return { ids: unique.slice(0, MAX_INSTITUTION_IDS).map((i) => i.id), matched: unique.length };
}

/**
 * Comparable form of a region or city name: accents, "State", "Region", "Province" and similar words
 * removed, so "Ashanti", "Ashanti Region" and "ashanti region" all match.
 */
export function placeKey(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^(?:state|province|region|county) of\s+/, "")
    .replace(/\s+(?:state|region|province|county|district|governorate|prefecture|oblast|department|municipality)$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Whether an institution lies in the named region or city (matched on OpenAlex `geo.region` and `geo.city`). */
export function inPlace(geo: Geo, name: string): boolean {
  const key = placeKey(name);
  return Boolean(key) && (placeKey(geo.region) === key || placeKey(geo.city) === key);
}

/**
 * Institution ids for Nigerian states plus regions or cities in other countries, merged into one list (an
 * author at any of them matches), most published first and capped at the OpenAlex OR limit.
 */
export async function resolvePlaceInstitutions(states: string[], regions: { country: string; name: string }[]): Promise<ResolvedInstitutions> {
  const byCountry = new Map<string, string[]>();
  for (const r of regions) byCountry.set(r.country, [...(byCountry.get(r.country) ?? []), r.name]);
  const groups = await Promise.all([
    nigeriaMatches(states),
    ...[...byCountry].map(async ([country, names]) => (await fetchInstitutions(country)).filter((i) => names.some((n) => inPlace(i.geo, n)))),
  ]);
  return capped(groups.flat());
}
