import type { ReactNode } from "react";
import { cx } from "@/components/ui";
import { legalAnchor } from "@/lib/legal/acceptance";

/** Inline **bold** only; everything else is plain text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
}

/**
 * Renders the small markdown subset used by help articles and legal documents: `##`/`###` headings,
 * numbered and bulleted lists, and paragraphs. No HTML is ever passed through.
 */
export function ArticleBody({
  markdown,
  headingClass = "mt-6 text-base font-bold text-ink",
  anchors = false,
}: {
  markdown: string;
  headingClass?: string;
  /** Gives each `##` heading an id from its first two words (legal pages: `/terms#acceptable-use`). */
  anchors?: boolean;
}) {
  const blocks: ReactNode[] = [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      const Tag = heading[1].length <= 2 ? "h2" : "h3";
      blocks.push(
        <Tag
          key={i}
          id={anchors && Tag === "h2" ? legalAnchor(heading[2]) : undefined}
          className={cx(Tag === "h2" ? headingClass : "mt-4 text-sm font-semibold text-ink", anchors && "scroll-mt-20")}
        >
          {inline(heading[2])}
        </Tag>,
      );
      i++;
      continue;
    }
    if (/^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) items.push(lines[i++].replace(/^\d+\.\s/, ""));
      blocks.push(
        <ol key={i} className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink">
          {items.map((t, k) => (
            <li key={k}>{inline(t)}</li>
          ))}
        </ol>,
      );
      continue;
    }
    if (/^[-*]\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s/.test(lines[i])) items.push(lines[i++].replace(/^[-*]\s/, ""));
      blocks.push(
        <ul key={i} className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink">
          {items.map((t, k) => (
            <li key={k}>{inline(t)}</li>
          ))}
        </ul>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\d+\.\s|[-*]\s)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(
      <p key={i} className="mt-3 text-sm leading-relaxed text-ink">
        {inline(para.join(" "))}
      </p>,
    );
  }
  return <div>{blocks}</div>;
}
