/**
 * Placing corrections on sections (by page, pasted or photographed text, or chosen sections) and the
 * instruction each section is rewritten with. Client-safe and pure.
 */
import { matchText } from "./match";
import { unitLabel, type Unit } from "./outline";
import { mapIsStale, unitsOnPage, type PageMap } from "./page-map";
import type { CorrectionItem, PreviewSection, UnplacedReason } from "./types";

export type Placement = { sections: PreviewSection[]; unplaced: { item: number; reason: UnplacedReason }[]; staleMap: boolean };

const QUOTE_LIMIT = 1_500;

function placeOne(item: CorrectionItem, units: Unit[], map: PageMap | null): string[] | UnplacedReason {
  const byId = new Map(units.map((u) => [u.id, u]));
  if (item.by === "page") {
    if (!map) return "no-page-map";
    const ids = item.page ? unitsOnPage(map, item.page, units) : null;
    if (!ids) return "page-not-found";
    const open = ids.filter((id) => !byId.get(id)?.locked);
    return open.length ? open : "locked";
  }
  if (item.by === "section") {
    const ids = (item.sectionIds ?? []).filter((id) => byId.has(id));
    if (!ids.length) return "empty";
    const open = ids.filter((id) => !byId.get(id)!.locked);
    return open.length ? open : "locked";
  }
  if (!item.text?.trim()) return "empty";
  const matches = matchText(units, item.text);
  if (matches.length) return matches.map((m) => m.id);
  const anywhere = matchText(units.map((u) => ({ ...u, locked: false })), item.text);
  return anywhere.length ? "locked" : "no-match";
}

/** Sections in document order with the corrections that apply to each, and the corrections that could not be placed. */
export function placeItems(items: CorrectionItem[], units: Unit[], map: PageMap | null, content: string): Placement {
  const hits = new Map<string, number[]>();
  const unplaced: Placement["unplaced"] = [];
  items.forEach((item, i) => {
    const placed = placeOne(item, units, map);
    if (typeof placed === "string") unplaced.push({ item: i, reason: placed });
    else for (const id of placed) hits.set(id, [...(hits.get(id) ?? []), i]);
  });
  const sections = units.filter((u) => hits.has(u.id)).map((u) => ({ id: u.id, label: unitLabel(u), items: hits.get(u.id)! }));
  const staleMap = Boolean(map && items.some((i) => i.by === "page") && mapIsStale(map, content));
  return { sections, unplaced, staleMap };
}

function quote(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > QUOTE_LIMIT ? `${flat.slice(0, QUOTE_LIMIT)}…` : flat;
}

/** The instruction for rewriting one section with the corrections placed on it. */
export function sectionInstruction(unit: Pick<Unit, "kind">, items: CorrectionItem[]): string {
  const lines = items.map((item, n) => {
    const parts = [`${n + 1}. What should change: ${item.change || "follow the handwritten notes below"}`];
    if (item.by === "page" && item.page) parts.push(`   Location: printed page ${item.page} (only the part of this section on that page, unless the change says otherwise).`);
    if ((item.by === "text" || item.by === "photo") && item.text) parts.push(`   Marked passage: "${quote(item.text)}"`);
    if (item.notes?.length) parts.push(`   Supervisor's handwritten notes: ${item.notes.map((n) => `"${n}"`).join("; ")}`);
    return parts.join("\n");
  });
  const scope =
    unit.kind === "intro"
      ? "The draft is the opening text of one chapter, before its first section. Return only that text, with no heading."
      : "The draft is one section of the document. Return only that section, keeping its heading exactly.";
  return [
    "Apply the supervisor's corrections below to the draft.",
    lines.join("\n"),
    "Change only what the corrections ask for. Keep the rest of the section as it is: its wording, order, sub-headings and source labels. A marked passage that is not in this section belongs to another section; ignore it here.",
    scope,
  ].join("\n\n");
}
