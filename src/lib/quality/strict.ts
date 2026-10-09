import { HEDGE_RE, attachTrailingMarkers, validateCitations } from "@/lib/ai/citations";
import { splitSentences } from "@/lib/rag/chunk";
import type { BuiltContext } from "@/lib/rag/context";

/** Tasks whose claims must each trace to a source. Others (Q&A, the student's own report, results) are written from the user's own data. */
export const STRICT_TASKS: ReadonlySet<string> = new Set(["lit-review", "background"]);

export type StrictResult = { text: string; removed: string[]; removedCount: number };

const MIN_WORDS = 8;
const KEPT_REMOVED = 20;

const isStructure = (line: string) => /^\s*(#{1,6}\s|\||\$\$|[-*_]{3,}$)/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line.trim());

/** A sentence is backed when it carries at least one citation that resolves to a supplied source. */
function isBacked(sentence: string, ctx: BuiltContext): boolean {
  const report = validateCitations(sentence, ctx, { requireCitations: false });
  return report.validRefs + report.repairedRefs > 0;
}

/**
 * Strict mode: drops every substantive sentence that no supplied or verified source backs (no citation, or only
 * citations that do not resolve), and reports what was dropped. Headings, tables, equations, short sentences and
 * "not reported in the source" statements stay. Paragraphs left empty disappear.
 */
export function applyStrictMode(text: string, ctx: BuiltContext): StrictResult {
  const removed: string[] = [];
  let removedCount = 0;
  const out: string[] = [];
  let inMath = false;
  for (const line of text.split("\n")) {
    if (/^\s*\$\$/.test(line)) {
      const t = line.trim();
      // A one-line `$$ x $$` equation opens and closes itself; a lone `$$` toggles the block.
      if (!(t.length > 4 && t.endsWith("$$"))) inMath = !inMath;
      out.push(line);
      continue;
    }
    if (inMath || !line.trim() || isStructure(line)) {
      out.push(line);
      continue;
    }
    const prefix = /^\s*(?:[-*+]|\d+[.)])\s+/.exec(line)?.[0] ?? "";
    const body = line.slice(prefix.length);
    const kept: string[] = [];
    for (const sentence of splitSentences(attachTrailingMarkers(body))) {
      const substantive = sentence.split(/\s+/).length >= MIN_WORDS && !HEDGE_RE.test(sentence);
      if (!substantive || isBacked(sentence, ctx)) kept.push(sentence);
      else {
        removedCount++;
        if (removed.length < KEPT_REMOVED) removed.push(sentence.length > 220 ? `${sentence.slice(0, 217)}...` : sentence);
      }
    }
    if (kept.length) out.push(`${prefix}${kept.join(" ")}`);
    else if (out.length && out[out.length - 1].trim()) out.push("");
  }
  return { text: out.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed, removedCount };
}
