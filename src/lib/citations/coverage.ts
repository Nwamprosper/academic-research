/**
 * Using every source: each source in the library is assigned to exactly one unit of writing (a batch of
 * sections), chosen by how well the source's title and abstract match the unit's headings. Deterministic (it
 * depends only on the metadata and the headings, never on retrieval), so a resumed or rewritten document
 * assigns the same way. A unit must cite the sources it was given; code checks that after drafting. Pure.
 */

export type CoverageUnit = {
  /** Stable id of the unit, e.g. `ch2:1` (segment key and batch index). */
  id: string;
  /** Chapter title, section titles and hints: what the unit is about. */
  focus: string;
};

export type CoverageSource = { key: string; title: string; abstract?: string | null; venue?: string | null };

const STOP = new Set(
  "a an and are as at be by for from has have in into is it its of on or that the their this to was were which with within without using use used study studies review literature".split(" "),
);

function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !STOP.has(w)).map(stem);
}

/** Crude plural/suffix stem so "factors" matches "factor" and "types" matches "type". */
function stem(w: string): string {
  return w.replace(/(ing|ies|es|s)$/, (m) => (m === "ies" ? "y" : "")).replace(/(.{3,})e$/, "$1");
}

/**
 * Source key to unit id. A source with no overlap with any heading goes to the unit with the fewest sources so
 * far (earliest first), so no source is left unassigned.
 */
export function assignSources(units: CoverageUnit[], sources: CoverageSource[]): Map<string, string> {
  const out = new Map<string, string>();
  if (!units.length) return out;
  const unitTokens = units.map((u) => new Set(tokens(u.focus)));
  const load = new Map(units.map((u) => [u.id, 0]));
  const pending: CoverageSource[] = [];
  for (const s of sources) {
    const title = new Set(tokens(s.title));
    const rest = new Set(tokens(`${s.abstract ?? ""} ${s.venue ?? ""}`));
    let best = -1;
    let bestScore = 0;
    unitTokens.forEach((set, i) => {
      let score = 0;
      for (const t of set) score += title.has(t) ? 3 : rest.has(t) ? 1 : 0;
      // Normalised by the unit's size so a long list of headings does not win every source.
      const scaled = score / Math.sqrt(Math.max(1, set.size));
      if (scaled > bestScore) {
        bestScore = scaled;
        best = i;
      }
    });
    if (best < 0) pending.push(s);
    else {
      out.set(s.key, units[best].id);
      load.set(units[best].id, (load.get(units[best].id) ?? 0) + 1);
    }
  }
  for (const s of pending) {
    const unit = units.reduce((a, b) => ((load.get(b.id) ?? 0) < (load.get(a.id) ?? 0) ? b : a));
    out.set(s.key, unit.id);
    load.set(unit.id, (load.get(unit.id) ?? 0) + 1);
  }
  return out;
}

/** Sources assigned to a unit, in library order. */
export function assignedTo(assignment: Map<string, string>, unitId: string, sources: CoverageSource[]): string[] {
  return sources.filter((s) => assignment.get(s.key) === unitId).map((s) => s.key);
}

/** Words per body page at the formats in use (1.5 spacing, 12 pt). */
export const WORDS_PER_PAGE = 300;

/**
 * Note for the student when a document cites fewer sources than its target (default one per body page). Never
 * pads: it only tells the student to add more. Null when the count meets the target.
 */
export function sourceCountNote(citedCount: number, bodyWords: number, target?: [number, number]): string | null {
  const min = target ? target[0] : Math.max(1, Math.round(bodyWords / WORDS_PER_PAGE));
  if (citedCount >= min) return null;
  return `${citedCount} sources are cited, and about ${min} are expected for a document of this length. Add more sources to the project and regenerate to cite them.`;
}
