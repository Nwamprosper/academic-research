import "katex/dist/katex.min.css";
import "./math.css";
import type { Element } from "hast";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { OUTPUT_COPY } from "@/lib/copy";
import { FIGURES_COPY } from "@/lib/copy/figures";
import { numberTables, tableLabels } from "@/lib/figures/tables";
import { DEFAULT_FIGURE_NUMBERING, FIGREF_TOKEN_RE, figureLabels, numberFigures, type FigureView } from "@/lib/figures/markdown";
import { prepareMarkdown, remarkSlots, type Slot } from "@/lib/generation/markdown";
import { UNSUPPORTED_FLAG } from "@/lib/generation/plain";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { chapterOpener } from "@/lib/export/format";
import { rehypeHeadingNumbers } from "@/lib/export/numbering";
import { labelSegments, narrativeLabel, plainLabel } from "@/lib/citations/render";
import { fileIdOfRef, parseCiteToken, type SourceBasis, type StoredReference } from "@/lib/generation/types";
import type { ScreenLayout } from "@/lib/templates/layout";
import { ExternalIcon } from "./icons";
import { Badge, cx } from "./ui";

type RefMap = Map<string, StoredReference>;
export type ScreenFigure = FigureView & { src: string | null };
type FigureMap = Map<string, ScreenFigure>;

const KATEX_OPTIONS = { throwOnError: false, strict: "ignore", errorColor: "var(--danger)" } as const;

function basisLabel(basis: SourceBasis) {
  if (basis === "upload") return UPLOADS_COPY.yourFile;
  if (basis === "own") return OUTPUT_COPY.ownWork;
  return basis === "pdf" ? OUTPUT_COPY.fullText : basis === "abstract" ? OUTPUT_COPY.abstractOnly : OUTPUT_COPY.noText;
}

export function BasisBadge({ basis }: { basis: SourceBasis }) {
  const tone = basis === "pdf" ? "oa" : basis === "abstract" ? "paywall" : basis === "upload" ? "accent" : "neutral";
  return <Badge tone={tone}>{basisLabel(basis)}</Badge>;
}

/** A label with its italic spans (`*et al.*`) set in italics. */
function LabelText({ label }: { label: string }) {
  return (
    <>
      {labelSegments(label).map((s, i) => (s.italic ? <em key={i}>{s.text}</em> : <Fragment key={i}>{s.text}</Fragment>))}
    </>
  );
}

function CitePart({ reference, narrative }: { reference: StoredReference; narrative?: boolean }) {
  const label = narrative ? narrativeLabel(reference.inText) : reference.inText;
  return (
    <span className="group/cite relative">
      <a
        href={`#ref-${reference.paperId}`}
        className="rounded-sm text-accent-ink decoration-accent/40 underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
      >
        <LabelText label={label} />
      </a>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-0 z-30 mb-1.5 w-72 max-w-[80vw] rounded-xl border border-line bg-surface p-3 text-left text-xs font-normal not-italic leading-snug text-ink opacity-0 shadow-pop transition-opacity group-focus-within/cite:visible group-focus-within/cite:opacity-100 group-hover/cite:visible group-hover/cite:opacity-100"
      >
        <span className="block font-semibold">{reference.title}</span>
        <span className="mt-1 block text-muted">{plainLabel(reference.inText)}</span>
        <span className="mt-2 block">
          <BasisBadge basis={reference.basis} />
        </span>
      </span>
    </span>
  );
}

function Unsupported() {
  return (
    <span
      className="rounded bg-danger-bg px-1 text-[0.8em] font-semibold text-danger"
      title={OUTPUT_COPY.unsupportedHint}
      aria-label={`${OUTPUT_COPY.unsupported}. ${OUTPUT_COPY.unsupportedHint}`}
    >
      {UNSUPPORTED_FLAG}
    </span>
  );
}

function Cite({ body, refs }: { body: string; refs: RefMap }) {
  const token = parseCiteToken(body);
  // Pages stay in the token for traceability; each source is shown once, without page numbers.
  const ids = [...new Set(token.refs.map((r) => r.paperId))];
  const known = ids.filter((id) => refs.has(id));
  const invalid = token.invalid + ids.length - known.length;
  const numeric = known.length > 0 && known.every((id) => /^[d+]$/.test(refs.get(id)!.inText));
  const narrative = Boolean(token.narrative) && !numeric;
  return (
    <>
      {known.length > 0 && (
        <span className="whitespace-normal">
          {numeric || narrative ? "" : "("}
          {known.map((id, i) => (
            <Fragment key={id}>
              {i > 0 && (numeric ? ", " : narrative ? (i === known.length - 1 ? " and " : ", ") : "; ")}
              <CitePart reference={refs.get(id)!} narrative={narrative} />
            </Fragment>
          ))}
          {numeric || narrative ? "" : ")"}
        </span>
      )}
      {invalid > 0 && (
        <>
          {known.length > 0 && " "}
          <Unsupported />
        </>
      )}
    </>
  );
}

function LivePlaceholder() {
  return (
    <span className="mx-0.5 rounded bg-sunken px-1 text-[0.75em] font-medium text-faint">{OUTPUT_COPY.liveCitation}</span>
  );
}

/** An uploaded figure in the text: its image, or a placeholder when the image was removed or is pending. */
function FigureSlot({ figure }: { figure: ScreenFigure | undefined }) {
  if (figure?.src && figure.hasImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- private, owner-only image route
      <img src={figure.src} alt={figure.caption} loading="lazy" className="mx-auto block h-auto max-h-[32rem] max-w-full rounded-lg ring-1 ring-line" />
    );
  }
  return (
    <span className="mx-auto block max-w-md rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
      {FIGURES_COPY.placeholder}
    </span>
  );
}

function SlotView({ slot, refs, live, figures }: { slot: Slot | undefined; refs: RefMap; live: boolean; figures: FigureMap }) {
  if (!slot) return null;
  if (slot.kind === "figure") return <FigureSlot figure={figures.get(slot.body)} />;
  if (slot.kind === "paper") {
    const ref = refs.get(slot.body);
    return ref ? <BasisBadge basis={ref.basis} /> : null;
  }
  if (slot.kind === "cite" && !live) return <Cite body={slot.body} refs={refs} />;
  return <LivePlaceholder />;
}

type SlotProps = { node?: Element; "data-slot"?: string };

function slotOf(props: SlotProps, slots: Slot[]): Slot | undefined {
  return slots[Number(props["data-slot"])];
}

/** A paragraph that holds only a `[[paper:…]]` label (summary sections) renders as the source badge. */
function paperParagraph(node: Element | undefined, slots: Slot[]): boolean {
  const children = node?.children.filter((c) => !(c.type === "text" && !c.value.trim())) ?? [];
  const only = children[0];
  return (
    children.length === 1 &&
    only.type === "element" &&
    only.tagName === "cite-slot" &&
    slots[Number(only.properties?.dataSlot)]?.kind === "paper"
  );
}

function plainText(node: Element | undefined): string {
  const walk = (n: Element["children"][number]): string =>
    n.type === "text" ? n.value : n.type === "element" ? n.children.map(walk).join("") : "";
  return node ? node.children.map(walk).join("").trim() : "";
}

const CAPTION_RE = /^(Table|Figure)\s+\d+(\.\d+)*\s*[:.\-\u2013]/i;

/** Table captions are bold and centred; figure captions are centred. */
function captionClass(text: string): string | undefined {
  const m = text.match(CAPTION_RE);
  if (!m) return undefined;
  return m[1].toLowerCase() === "table" ? "doc-caption font-bold" : "doc-caption";
}

function buildComponents(slots: Slot[], refs: RefMap, live: boolean, figures: FigureMap, layout?: ScreenLayout): Components {
  const heading = (level: 1 | 2) =>
    function Heading({ node, children }: { node?: Element; children?: ReactNode }) {
      const opener = chapterOpener(plainText(node), layout?.chapterStyle);
      if (opener) {
        const inline = layout?.chapterStyle === "1";
        return (
          <h2 className="pt-6 text-center text-lg font-bold uppercase tracking-wide text-ink">
            <span className={inline ? "mr-2" : "block"}>{opener.label}</span>
            {opener.title && <span className={inline ? "text-balance" : "block text-balance"}>{opener.title}</span>}
          </h2>
        );
      }
      return (
        <h2 className={cx("text-balance font-bold tracking-tight text-ink", level === 1 ? "pt-4 text-xl" : "pt-4 text-lg")}>{children}</h2>
      );
    };
  const minor = ({ children }: { children?: ReactNode }) => <h4 className="pt-1 text-sm font-semibold text-muted">{children}</h4>;
  return {
    h1: heading(1),
    h2: heading(2),
    h3: ({ children }) => <h3 className="pt-2 text-base font-semibold text-ink">{children}</h3>,
    h4: minor,
    h5: minor,
    h6: minor,
    p: ({ node, children }) => (
      <p className={paperParagraph(node, slots) ? "-mt-2" : captionClass(plainText(node))}>{children}</p>
    ),
    ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-6 marker:text-faint">{children}</ul>,
    ol: ({ children, start }) => (
      <ol start={start} className="list-decimal space-y-1.5 pl-6 marker:text-faint">
        {children}
      </ol>
    ),
    hr: () => <hr className="border-line" />,
    strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
    blockquote: ({ children }) => <blockquote className="border-l-2 border-line-strong pl-4 text-muted">{children}</blockquote>,
    a: ({ href, children }) => (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-accent-ink underline underline-offset-2">
        {children}
      </a>
    ),
    code: ({ children, className }) => (
      <code className={cx("rounded bg-sunken px-1 py-0.5 font-mono text-[0.85em]", className)}>{children}</code>
    ),
    pre: ({ children }) => <pre className="overflow-x-auto rounded-xl bg-sunken p-4 text-sm leading-6 [&_code]:bg-transparent [&_code]:p-0">{children}</pre>,
    table: ({ children }) => (
      <div className="output-table -mx-1 overflow-x-auto px-1" role="region" tabIndex={0}>
        <table className="w-full min-w-max border-collapse text-sm leading-6">{children}</table>
      </div>
    ),
    th: ({ children, style }) => (
      <th style={style} className="border-b border-line-strong px-3 py-2 text-left font-semibold text-ink">
        {children}
      </th>
    ),
    td: ({ children, style }) => (
      <td style={style} className="border-b border-line px-3 py-2 align-top">
        {children}
      </td>
    ),
    "cite-slot": (props: SlotProps) => <SlotView slot={slotOf(props, slots)} refs={refs} live={live} figures={figures} />,
  } as Components;
}

/**
 * Renders generated Markdown (GFM tables included) with LaTeX via KaTeX and cite tokens as
 * linked author-year citations in the references' style (APA by default). Raw source markers (live stream) show as a neutral placeholder until
 * the citation check has resolved them; unfinished equations wait for their closing delimiter.
 */
export function OutputDocument({
  markdown,
  references,
  live = false,
  layout,
  figures,
  whole,
}: {
  markdown: string;
  references: StoredReference[];
  /** Streaming text: every citation shows as a placeholder until the saved output is loaded. */
  live?: boolean;
  /** The document's layout: same font, spacing, chapter openers and section numbers as the PDF. */
  layout?: ScreenLayout;
  /**
   * The project's uploaded figures, numbered and captioned where the text places them. Without them
   * (streaming text, previews) placed figures show as placeholders and references read "the figure".
   */
  figures?: ScreenFigure[];
  /** The whole document when `markdown` is one part of it, so figure numbers match the export. */
  whole?: string;
}) {
  const refs: RefMap = new Map(references.map((r) => [r.paperId, r]));
  const figureMap: FigureMap = new Map((figures ?? []).map((f) => [f.id, f]));
  const numbering = layout?.figures ?? DEFAULT_FIGURE_NUMBERING;
  const tabled = numberTables(markdown, numbering, tableLabels(whole ?? markdown, numbering.numbering));
  const numbered =
    live || !figures
      ? tabled.replace(FIGREF_TOKEN_RE, OUTPUT_COPY.theFigure)
      : numberFigures(tabled, figureMap, numbering, figureLabels(whole ?? markdown, figureMap, numbering.numbering));
  const { text, slots } = prepareMarkdown(numbered, live);
  return (
    <div
      className={cx("output-doc space-y-4 text-[0.9375rem] leading-7 text-ink", layout?.justified && "sm:text-justify")}
      style={layout ? { fontFamily: layout.fontStack, lineHeight: Math.max(layout.lineHeight, 1.5) } : undefined}
    >
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath, remarkSlots]}
        rehypePlugins={
          layout
            ? [
                [rehypeKatex, KATEX_OPTIONS],
                [rehypeHeadingNumbers, { chapterStyle: layout.chapterStyle, sectionStyle: layout.sectionStyle }],
              ]
            : [[rehypeKatex, KATEX_OPTIONS]]
        }
        components={buildComponents(slots, refs, live, figureMap, layout)}
      >
        {text}
      </Markdown>
    </div>
  );
}

export function ReferenceList({ references, projectId }: { references: StoredReference[]; projectId: string }) {
  const cited = references.filter((r) => r.cited);
  const uncited = references.filter((r) => !r.cited);
  return (
    <div>
      {cited.length > 0 && (
        <ol className="space-y-3">
          {cited.map((r) => (
            <ReferenceItem key={r.paperId} reference={r} projectId={projectId} />
          ))}
        </ol>
      )}
      {uncited.length > 0 && (
        <details className="group mt-5">
          <summary className="cursor-pointer list-none text-xs font-semibold text-muted hover:text-ink">
            {OUTPUT_COPY.notCited} ({uncited.length})
          </summary>
          <ol className="mt-3 space-y-3">
            {uncited.map((r) => (
              <ReferenceItem key={r.paperId} reference={r} projectId={projectId} />
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function ReferenceItem({ reference, projectId }: { reference: StoredReference; projectId: string }) {
  const fileId = fileIdOfRef(reference.paperId);
  return (
    <li id={`ref-${reference.paperId}`} className="scroll-mt-24 rounded-xl px-3 py-2.5 ring-1 ring-line target:bg-accent-soft target:ring-accent">
      <p className="text-sm leading-relaxed text-ink">{reference.text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <BasisBadge basis={reference.basis} />
        {fileId ? (
          <a href={`/api/files/${encodeURIComponent(fileId)}`} className="text-xs font-semibold text-accent hover:underline">
            {UPLOADS_COPY.download}
          </a>
        ) : (
          <Link href={`/papers/${reference.paperId}?project=${projectId}`} className="text-xs font-semibold text-accent hover:underline">
            {OUTPUT_COPY.openPaper}
          </Link>
        )}
        {reference.url && (
          <a
            href={reference.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink"
          >
            {reference.doi ? `doi:${reference.doi}` : hostOf(reference.url)}
            <ExternalIcon className="size-3" />
          </a>
        )}
      </div>
    </li>
  );
}
