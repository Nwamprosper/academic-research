/** Pure rules for which legal documents a user still has to accept. */

export type ActiveDoc = { id: string; type: string; version: string; material: boolean };
export type ConsentRow = { documentId: string; documentType: string };

export type AcceptanceState<T extends ActiveDoc = ActiveDoc> = {
  /** Documents to accept now; empty when the user is up to date. */
  pending: T[];
  /** True when the user accepted an earlier version (the gate says "updated" rather than "welcome"). */
  reaccept: boolean;
};

/**
 * A document needs acceptance when the user has never accepted that type, or when the active version is
 * material and was not accepted yet. Minor (non-material) versions inherit an earlier acceptance.
 */
export function acceptanceState<T extends ActiveDoc>(active: T[], records: ConsentRow[]): AcceptanceState<T> {
  const acceptedIds = new Set(records.map((r) => r.documentId));
  const acceptedTypes = new Set(records.map((r) => r.documentType));
  const pending = active.filter((doc) => !acceptedIds.has(doc.id) && (doc.material || !acceptedTypes.has(doc.type)));
  return { pending, reaccept: pending.some((doc) => acceptedTypes.has(doc.type)) };
}

/** `## 3. Acceptable use and academic integrity` → `acceptable-use`: the first two words of the heading. */
export function legalAnchor(heading: string): string {
  const words = heading
    .replace(/^\d+(\.\d+)*\.?\s*/, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return words.slice(0, 2).join("-");
}
