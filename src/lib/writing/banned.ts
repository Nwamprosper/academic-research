/**
 * Phrases a finished document must not contain, kept as data so the list is easy to extend. Two kinds:
 * "process" (text that reveals how it was produced) and "stock" (filler and cliches). `scanBanned` is plain code
 * (no model call); a match sends only that section back once with the offending sentence flagged.
 *
 * Patterns are written around context, not bare words, so ordinary academic text passes ("the model predicts",
 * "the user interface", "supplied by the manufacturer" are fine).
 */
import { splitSentences } from "@/lib/rag/chunk";

export type BannedPattern = { id: string; kind: "process" | "stock"; pattern: RegExp };

const MATERIAL = "(?:sources?|abstracts?|literature|articles?|papers?|studies|materials?|texts?|documents?|excerpts?|information)";

export const BANNED_PATTERNS: readonly BannedPattern[] = [
  { id: "supplied-sources", kind: "process", pattern: new RegExp(`\\b${MATERIAL}\\s+(?:that\\s+)?(?:were|was|have\\s+been|has\\s+been|are|is|being)?\\s*(?:supplied|provided|given|made\\s+available)\\b(?!\\s+by\\b)`, "i") },
  { id: "provided-sources", kind: "process", pattern: new RegExp(`\\b(?:the|these|those|this)\\s+(?:supplied|provided)\\s+${MATERIAL}\\b`, "i") },
  { id: "available-to", kind: "process", pattern: /\bavailable\s+to\s+(?:this|the)\s+(?:review|study|paper|author)\b/i },
  { id: "abstract-only", kind: "process", pattern: /\b(?:read|reviewed|examined|accessed|seen|known|available|assessed)\s+(?:only\s+)?(?:through|via|from|as|in)\s+(?:their\s+|its\s+|the\s+)?(?:abstracts?|summar(?:y|ies))(?:\s+only)?\b/i },
  { id: "abstract-based", kind: "process", pattern: /\b(?:based\s+on|from)\s+(?:its|the|their)\s+abstracts?\s+only\b|\babstract[- ]only\b|\bonly\s+(?:the\s+)?abstracts?\s+(?:was|were|is|are)\b/i },
  { id: "as-an-ai", kind: "process", pattern: /\bas\s+an?\s+(?:ai|a\.i\.|language\s+model|large\s+language\s+model|assistant)\b|\bi\s+am\s+an?\s+ai\b/i },
  { id: "the-model-prompt", kind: "process", pattern: /\bthe\s+(?:model|assistant)\s+(?:was|were|has\s+been|had\s+been)\s+(?:given|provided|supplied|prompted|asked|instructed)\b|\bthe\s+prompt\b(?=[^.]{0,40}\b(?:asks?|says?|states?|requires?|instructs?|provided|given)\b)|\bthe\s+user(?:'s)?\s+(?:request|prompt|instructions?)\b/i },
  { id: "based-on-info", kind: "process", pattern: /\bbased\s+on\s+the\s+(?:information|material|sources?|text)\s+(?:provided|supplied|given|available|above)\b/i },
  { id: "this-response", kind: "process", pattern: /\b(?:in\s+this\s+(?:response|answer|draft)|this\s+draft|this\s+response|the\s+(?:above|following)\s+(?:response|draft))\b/i },
  { id: "apology", kind: "process", pattern: /\b(?:i\s+apologi[sz]e|i\s+am\s+sorry|sorry\s+for|i\s+hope\s+this\s+helps|i\s+cannot\s+(?:access|browse|verify)|unable\s+to\s+(?:access|browse))\b/i },
  { id: "placeholder-field", kind: "process", pattern: /\[(?:topic|insert[^\]]*|add[^\]]*|your[^\]]*|name\s+of[^\]]*|to\s+be\s+(?:added|completed)[^\]]*|todo|tbd|citation\s+needed|n\s*=\s*\?)\]/i },
  { id: "note-to-student", kind: "process", pattern: /\b(?:note\s+to\s+(?:the\s+)?(?:student|author|reader)|you\s+(?:may|might|should|could)\s+(?:wish\s+to\s+)?(?:add|include|insert)\b)/i },
  { id: "important-to-note", kind: "stock", pattern: /\bit\s+(?:is|should\s+be)\s+(?:important|worth|essential|crucial)\s+to\s+(?:note|mention|highlight|emphasi[sz]e|remember)\b/i },
  { id: "crucial-role", kind: "stock", pattern: /\bplays?\s+(?:a|an)\s+(?:crucial|vital|pivotal|key|significant|important)\s+role\b/i },
  { id: "todays-world", kind: "stock", pattern: /\bin\s+today['’]s\s+(?:world|society|digital\s+age|fast-paced\s+world|modern\s+world)\b/i },
  { id: "delve", kind: "stock", pattern: /\bdelv(?:e|es|ed|ing)\b/i },
  { id: "taken-together", kind: "stock", pattern: /\btaken\s+together\b/i },
  { id: "tapestry", kind: "stock", pattern: /\b(?:rich\s+tapestry|ever-evolving\s+landscape|in\s+the\s+realm\s+of|navigate\s+the\s+complexities)\b/i },
];

export type BannedHit = { id: string; kind: BannedPattern["kind"]; sentence: string };

/** Headings, tables and cite tokens are not prose: only paragraph text is scanned. */
function prose(text: string): string[] {
  return text
    .replace(/\[\[[^\]]*\]\]/g, "")
    .replace(/\[\s*[PF]\d+\b[^\]\n]{0,240}\]/g, "")
    .split(/\n\s*\n|\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^#{1,6}\s/.test(l) && !/^\|/.test(l) && !/^[-*_]{3,}$/.test(l));
}

/** Every banned phrase found in the text, with the sentence it sits in (one hit per pattern and sentence). */
export function scanBanned(text: string, patterns: readonly BannedPattern[] = BANNED_PATTERNS): BannedHit[] {
  const hits: BannedHit[] = [];
  for (const line of prose(text)) {
    for (const sentence of splitSentences(line)) {
      for (const p of patterns) {
        if (p.pattern.test(sentence)) hits.push({ id: p.id, kind: p.kind, sentence: sentence.trim() });
      }
    }
  }
  return hits;
}

/** The note added to a regeneration request: the offending sentences, each to be rewritten without the phrase. */
export function flaggedNote(hits: BannedHit[]): string {
  const sentences = [...new Set(hits.map((h) => h.sentence))].slice(0, 8);
  return `\n\nNote: the previous answer broke the writing standard in these sentences. Rewrite the passage so that none of them (or anything like them) appears, keeping every cite label and fact that is supported:\n${sentences.map((s) => `- ${s}`).join("\n")}`;
}
