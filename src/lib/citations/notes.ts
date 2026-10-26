/**
 * Generation notes: a short per-document list for the student of what the writer could not do fully (a citation
 * that could not be matched, a source left uncited, too few sources). Segments keep their own notes in
 * `checks.notes`; the finished document gathers them. Pure.
 */
import { sourceCountNote } from "./coverage";

export const countWords = (text: string) => (text.match(/\S+/g) ?? []).length;

function notesOf(checks: unknown): string[] {
  if (!checks || typeof checks !== "object" || !("notes" in checks)) return [];
  const value = (checks as { notes: unknown }).notes;
  return Array.isArray(value) ? value.filter((n): n is string => typeof n === "string") : [];
}

/** Segment notes in order, de-duplicated, then the source-count note when the document cites too few sources. */
export function generationNotes(
  segmentChecks: unknown[],
  document: { cited: number; bodyWords: number; target?: [number, number] },
): string[] {
  const all = segmentChecks.flatMap(notesOf);
  const count = sourceCountNote(document.cited, document.bodyWords, document.target);
  if (count) all.push(count);
  return [...new Set(all)];
}
