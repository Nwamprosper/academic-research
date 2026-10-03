import { CITE_TOKEN_RE, parseCiteToken, type CiteToken, type StoredReference } from "./types";

export const UNSUPPORTED_FLAG = "[unsupported citation]";

/** Summary sections start with `[[paper:<paperId>]]` on its own line (rendered as the source label). */
export const PAPER_TOKEN_RE = /^\[\[paper:([^\]]+)\]\]$/;
const PAPER_TOKEN_LINE_RE = /^\[\[paper:[^\]]+\]\][ \t]*(?:\r?\n)+/gm;

/** Harvard in-text citation for a token, e.g. "(Smith et al., 2021, p. 4; Okafor, 2019)". */
export function citeText(token: CiteToken, refs: Map<string, StoredReference>): string {
  const byPaper = new Map<string, number[]>();
  for (const r of token.refs) {
    const pages = byPaper.get(r.paperId) ?? [];
    if (r.page != null && !pages.includes(r.page)) pages.push(r.page);
    byPaper.set(r.paperId, pages);
  }
  const parts = [...byPaper]
    .filter(([id]) => refs.has(id))
    .map(([id, pages]) => {
      const sorted = pages.sort((a, b) => a - b);
      const pageText = sorted.length === 0 ? "" : sorted.length === 1 ? `, p. ${sorted[0]}` : `, pp. ${sorted.join(", ")}`;
      return `${refs.get(id)!.inText}${pageText}`;
    });
  const pieces: string[] = [];
  if (parts.length) pieces.push(`(${parts.join("; ")})`);
  if (token.invalid || parts.length < byPaper.size) pieces.push(UNSUPPORTED_FLAG);
  return pieces.join(" ");
}

/**
 * Plain text for the clipboard: Harvard citations in the text plus the cited reference list.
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

/** Live (streaming) text still carries raw `[P1:c3 p.4]` markers; they are shown as a neutral placeholder. */
export const RAW_MARKER_RE = /\[\s*P\d+\b[^\]\n]{0,240}\]/g;
