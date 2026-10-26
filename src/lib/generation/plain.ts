import { joinCitationLabels } from "@/lib/ai/citation-styles";
import { narrativeLabel, plainLabel } from "@/lib/citations/render";
import { CITE_TOKEN_RE, parseCiteToken, type CiteToken, type StoredReference } from "./types";

export const UNSUPPORTED_FLAG = "[unsupported citation]";

/** Summary sections start with `[[paper:<paperId>]]` on its own line (rendered as the source label). */
export const PAPER_TOKEN_RE = /^\[\[paper:([^\]]+)\]\]$/;
const PAPER_TOKEN_LINE_RE = /^\[\[paper:[^\]]+\]\][ \t]*(?:\r?\n)+/gm;

/** "Odibo (2023)", "Odibo (2023) and Eze (2021)", "A (2020), B (2021) and C (2022)". */
export function narrativeJoin(labels: string[]): string {
  const items = labels.map(narrativeLabel);
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * In-text citation for a token in the references' style, e.g. "(Smith et al., 2021; Okafor, 2019)". Pages
 * stay in the token for traceability but are not displayed; each source appears once.
 */
export function citeText(token: CiteToken, refs: Map<string, StoredReference>, seen?: Set<string>): string {
  const ids = [...new Set(token.refs.map((r) => r.paperId))];
  // `seen` (ids already cited, in reading order) lets a corporate author be named in full once, then abbreviated.
  const parts = ids
    .filter((id) => refs.has(id))
    .map((id) => {
      const ref = refs.get(id)!;
      const label = seen?.has(id) && ref.inTextLater ? ref.inTextLater : ref.inText;
      seen?.add(id);
      return label;
    });
  const pieces: string[] = [];
  if (parts.length) pieces.push(token.narrative ? narrativeJoin(parts) : joinCitationLabels(parts));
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
  const seen = new Set<string>();
  const body = content
    .replace(PAPER_TOKEN_LINE_RE, "")
    .replace(CITE_TOKEN_RE, (_, inner: string) => plainLabel(citeText(parseCiteToken(inner), byId, seen)));
  const cited = references.filter((r) => r.cited);
  const parts = [body.trim()];
  if (cited.length) parts.push(`${referencesHeading}\n\n${cited.map((r) => r.text).join("\n")}`);
  if (footer) parts.push(footer);
  return parts.join("\n\n");
}

/** Live (streaming) text still carries raw `[P1:c3 p.4]` / `[F1:c2]` markers; they are shown as a neutral placeholder. */
export const RAW_MARKER_RE = /\[\s*[PF]\d+\b[^\]\n]{0,240}\]/g;
