/** Nigeria's six geopolitical zones and 36 states plus the FCT, used by the sub-national region filter. */

export type NigeriaZone = { id: string; label: string; states: string[] };

export const NIGERIA_ZONES: NigeriaZone[] = [
  { id: "north-central", label: "North-Central", states: ["Benue", "Kogi", "Kwara", "Nasarawa", "Niger", "Plateau", "FCT"] },
  { id: "north-east", label: "North-East", states: ["Adamawa", "Bauchi", "Borno", "Gombe", "Taraba", "Yobe"] },
  { id: "north-west", label: "North-West", states: ["Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Sokoto", "Zamfara"] },
  { id: "south-east", label: "South-East", states: ["Abia", "Anambra", "Ebonyi", "Enugu", "Imo"] },
  { id: "south-south", label: "South-South", states: ["Akwa Ibom", "Bayelsa", "Cross River", "Delta", "Edo", "Rivers"] },
  { id: "south-west", label: "South-West", states: ["Ekiti", "Lagos", "Ogun", "Ondo", "Osun", "Oyo"] },
];

export const NIGERIA_STATES: string[] = NIGERIA_ZONES.flatMap((z) => z.states).sort((a, b) => a.localeCompare(b));

export function zoneLabel(id: string) {
  return NIGERIA_ZONES.find((z) => z.id === id)?.label ?? id;
}

export function stateLabel(state: string) {
  return state === "FCT" ? "FCT (Abuja)" : `${state} State`;
}

/** States covered by the selected zones and individual states, without duplicates. */
export function expandNigeriaSelection(zones: string[], states: string[]) {
  const fromZones = NIGERIA_ZONES.filter((z) => zones.includes(z.id)).flatMap((z) => z.states);
  return Array.from(new Set([...fromZones, ...states.filter((s) => NIGERIA_STATES.includes(s))]));
}
