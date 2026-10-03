import "server-only";
import { NIGERIA_STATES } from "./nigeria";

/**
 * Sub-national region filter for Nigeria.
 *
 * OpenAlex cannot filter works by state, so the filter resolves institutions instead: every OpenAlex
 * institution with `country_code:NG` is placed in a state from its `geo.region` (e.g. "Enugu State"),
 * or, when that is empty, from its `geo.city` via the table below. Works are then filtered with
 * `authorships.institutions.lineage:<ids>`, i.e. at least one author is affiliated with an institution
 * in the selected states. Institutions whose state cannot be determined are left out.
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

type Institution = { id: string; works: number; state: string | null };

type InstitutionsResponse = {
  meta?: { count?: number };
  results?: { id: string; works_count?: number; geo?: { region?: string | null; city?: string | null } }[];
};

async function fetchNigerianInstitutions(): Promise<Institution[]> {
  const out: Institution[] = [];
  for (let page = 1; page <= 5; page++) {
    const params = new URLSearchParams({
      filter: "country_code:NG",
      "per-page": "200",
      page: String(page),
      select: "id,works_count,geo",
    });
    if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
    if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);
    const response = await fetch(`https://api.openalex.org/institutions?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: INSTITUTIONS_TTL_SECONDS },
    });
    if (!response.ok) throw new Error(`OpenAlex institutions returned ${response.status}`);
    const data = (await response.json()) as InstitutionsResponse;
    for (const inst of data.results ?? []) {
      out.push({
        id: inst.id.replace(/^https?:\/\/openalex\.org\//, ""),
        works: inst.works_count ?? 0,
        state: institutionState(inst.geo),
      });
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

/** Institution ids in the given states, most published first, capped at the OpenAlex OR limit. */
export async function resolveNigeriaInstitutions(states: string[]): Promise<ResolvedInstitutions> {
  const wanted = new Set(states);
  const matches = (await fetchNigerianInstitutions())
    .filter((i) => i.state && wanted.has(i.state))
    .sort((a, b) => b.works - a.works);
  return { ids: matches.slice(0, MAX_INSTITUTION_IDS).map((i) => i.id), matched: matches.length };
}
