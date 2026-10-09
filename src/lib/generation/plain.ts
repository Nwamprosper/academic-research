import { joinCitationLabels } from "@/lib/ai/citation-styles";
import { CITE_TOKEN_RE, parseCiteToken, type CiteToken, type StoredReference } from "./types";

export const UNSUPPORTED_FLAG = "[unsupported citation]";

/** Summary sections start with `[[paper:<paperId>]]` on its own line (rendered as the source label). */
export const PAPER_TOKEN_RE = /^\[\[paper:([^\]]+)\]\]$/;
const PAPER_TOKEN_LINE_RE = /^\[\[paper:[^\]]+\]\][ \t]*(?:\r?\n)+/gm;

/**
 * In-text citation for a token in the references' style, e.g. "(Smith et al., 2021; Okafor, 2019)". Pages
 * stay in the token for traceability but are not displayed; each source appears once.
 */
export function citeText(token: CiteToken, refs: Map<string, StoredReference>): string {
  const ids = [...new Set(token.refs.map((r) => r.paperId))];
  const parts = ids.filter((id) => refs.has(id)).map((id) => refs.get(id)!.inText);
  const pieces: string[] = [];
  if (parts.length) pieces.push(joinCitationLabels(parts));
  if (token.invalid || parts.length < ids.length) pieces.push(UNSUPPORTED_FLAG);
  return pieces.join(" ");
}

/**
 * Plain text for the clipboard: citations in the text plus the cited reference list (in the style the
 * references were rendered in).
 * Markdown and LaTeX sources (`$...$`, `$$...$$`) are kept as written so they can be pasted into editors.
 */
export function toPlainText(content: string, references: StoredReference[], referencesHeading: string, footer?: string): string {
  const byId = new Map(references.map((r) => [r.paperId, r]));
  const body = content
    .replace(PAPER_TOKEN_LINE_RE, "")
    .replace(CITE_TOKEN_RE, (_, inner: string) => citeText(parseCiteToken(inner), byId));
  const cited = references.filter((r) => r.cited);
  const parts = [body.trim()];
  if (cited.length) parts.push(`${referencesHeading}\n\n${cited.map((r) => r.text).join("\n")}`);
  if (footer) parts.push(footer);
  return parts.join("\n\n");
}

/** Live (streaming) text still carries raw `[P1:c3 p.4]` / `[F1:c2]` markers; they are shown as a neutral placeholder. */
export const RAW_MARKER_RE = /\[\s*[PF]\d+\b[^\]\n]{0,240}\]/g;
