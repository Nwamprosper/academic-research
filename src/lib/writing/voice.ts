/**
 * Voice check (plain code, no model call): a personal document is written by the student about their own
 * work, so a sentence that speaks of "the student", "the trainee" or uses he/she/him/his/her about the author is
 * flagged. Quotations, citations, headings, tables and the reference list are ignored. Only if something is
 * flagged does `rewriteVoice` make one targeted rewrite of just those sentences in the chosen style.
 */
import { splitSentences } from "@/lib/rag/chunk";

export const WRITING_STYLES = ["first", "impersonal"] as const;
export type WritingStyle = (typeof WRITING_STYLES)[number];

export function normaliseWritingStyle(value: unknown): WritingStyle {
  return value === "impersonal" ? "impersonal" : "first";
}

const FLAG_RE = /\b(?:the student|the trainee|the intern|she|her|he|his|him|herself|himself)\b/i;

/** What each style asks of the writer; used by the system prompt and the rewrite request. */
export const VOICE_TEXT: Record<WritingStyle, string> = {
  first:
    "Write in the first person (\"I\", \"my\", and \"we\" for team work), for example \"I was assigned to the maintenance department\" and \"My supervisor taught me...\". Never write \"the student\", \"the trainee\" or \"the intern\", or \"she\", \"her\", \"he\", \"his\", \"him\", \"herself\" or \"himself\", about the author, and never guess the author's gender. Refer to other people by role or name (the company, my supervisor, the head of department).",
  impersonal:
    "Write in a formal, impersonal style with no \"I\", \"my\" or \"we\" and no he/she/his/her about the author, using passive or neutral phrasing, for example \"The training was carried out in the production department.\" Never write \"the student\", \"the trainee\" or \"the intern\" about the author, and never guess the author's gender. Refer to other people by role or name (the company, the supervisor, the head of department).",
};

/** Prose outside quotation marks, cite labels and author-year citations. */
function proseOf(sentence: string): string {
  return sentence
    .replace(/"[^"\n]*"|“[^”\n]*”/g, " ")
    .replace(/\[\[[^\]]*\]\]/g, " ")
    .replace(/\[\s*[PF]\d+\b[^\]\n]{0,240}\]/g, " ")
    .replace(/\([^()\n]{0,120}\b(?:19|20)\d{2}[a-z]?\)/g, " ");
}

/** Sentences about the author in the third person (text before "## References" only). */
export function findThirdPerson(text: string): string[] {
  const body = text.split(/^##[ \t]+References[ \t]*$/im)[0];
  const hits: string[] = [];
  for (const raw of body.split(/\n\s*\n/)) {
    const para = raw.trim();
    if (!para || /^#{1,6}\s/.test(para) || /^\|/.test(para) || /^\$\$/.test(para)) continue;
    for (const sentence of splitSentences(para)) {
      // A sentence that cites a source speaks of that source's authors, not of the student.
      if (/\[\[[^\]]*\]\]|\[\s*[PF]\d+\b/.test(sentence) || /\([^()\n]{0,120}\b(?:19|20)\d{2}[a-z]?\)/.test(sentence)) continue;
      if (FLAG_RE.test(proseOf(sentence)) && !hits.includes(sentence.trim())) hits.push(sentence.trim());
    }
  }
  return hits;
}

export function voiceRewriteRequest(sentences: string[], style: WritingStyle): string {
  return `These sentences refer to the author in the third person. Rewrite each one so that it does not. ${VOICE_TEXT[style]}\nKeep every fact, number, name, placeholder in square brackets and cite label exactly as written; add nothing. Return only the rewritten sentences, in the same order, separated by a line containing only ---.\n\n${sentences.join("\n\n---\n\n")}`;
}

const MAX_SENTENCES = 12;

/**
 * One targeted rewrite of the flagged sentences (`rewrite` makes the single model call), put back in place.
 * Returns the original text unless the answer has one sentence per flagged sentence; a replacement that is
 * itself flagged is not used.
 */
export async function rewriteVoice(text: string, style: WritingStyle, rewrite: (request: string) => Promise<string>): Promise<string> {
  const flagged = findThirdPerson(text).slice(0, MAX_SENTENCES);
  if (!flagged.length) return text;
  const answer = (await rewrite(voiceRewriteRequest(flagged, style))).trim().replace(/^```(?:markdown)?\s*\n|\n```\s*$/g, "");
  const parts = answer.split(/\n\s*---\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (parts.length !== flagged.length) return text;
  let out = text;
  flagged.forEach((original, i) => {
    if (!findThirdPerson(parts[i]).length && out.includes(original)) out = out.replace(original, () => parts[i]);
  });
  return out;
}
