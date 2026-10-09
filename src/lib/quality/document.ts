import { QUALITY_COPY } from "@/lib/copy/quality";
import type { StoredReference } from "@/lib/generation/types";
import type { ConfirmItem, QualityReport } from "./types";

const DOI_FORMAT = /^10\.\d{4,9}\/\S+$/i;

/** What a chapter's `checks` hold when strict mode left sentences out. */
function removedBy(checks: unknown): { removed: string[]; removedCount: number } {
  const quality = checks && typeof checks === "object" ? (checks as { quality?: { removed?: unknown; removedCount?: unknown } }).quality : undefined;
  const removed = Array.isArray(quality?.removed) ? quality.removed.filter((r): r is string => typeof r === "string") : [];
  return { removed, removedCount: typeof quality?.removedCount === "number" ? quality.removedCount : 0 };
}

/**
 * The extra verification pass for a finished full document: what strict mode left out of each chapter, and the
 * cited references that carry no DOI or a DOI in an unusual format. Pure.
 */
export function documentQuality(segmentChecks: unknown[], references: StoredReference[]): QualityReport {
  const removed: string[] = [];
  let removedCount = 0;
  for (const checks of segmentChecks) {
    const part = removedBy(checks);
    removedCount += part.removedCount;
    for (const sentence of part.removed) if (removed.length < 20) removed.push(sentence);
  }
  const confirm: ConfirmItem[] = [];
  for (const ref of references.filter((r) => r.cited)) {
    if (ref.basis === "upload") continue;
    if (!ref.doi) confirm.push({ kind: "reference", text: QUALITY_COPY.confirm.reference(ref.title, QUALITY_COPY.issue.noDoi) });
    else if (!DOI_FORMAT.test(ref.doi.trim())) confirm.push({ kind: "reference", text: QUALITY_COPY.confirm.reference(ref.title, QUALITY_COPY.issue.badDoi(ref.doi)) });
    if (ref.basis === "abstract") confirm.push({ kind: "source", text: QUALITY_COPY.confirm.abstractOnly(ref.title) });
  }
  if (removedCount) confirm.push({ kind: "claims", text: QUALITY_COPY.confirm.removed(removedCount) });
  return { tier: "priority", removed, removedCount, confirm: confirm.slice(0, 40) };
}
