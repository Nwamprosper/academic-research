import type { PaperAuthor } from "@/lib/academic/types";
import { doiUrl } from "@/lib/academic/doi";
import { ExternalIcon } from "./icons";
import { Badge, buttonClass } from "./ui";

type PaperLinks = {
  doi: string | null;
  landingUrl: string | null;
  isOpenAccess: boolean;
  oaPdfUrl: string | null;
};

export function formatAuthors(authors: unknown, max = 6) {
  const list = Array.isArray(authors) ? (authors as PaperAuthor[]).map((a) => a.name) : [];
  if (list.length === 0) return "Authors not listed";
  return list.length > max ? `${list.slice(0, max).join(", ")} et al.` : list.join(", ");
}

export function AccessBadge({ isOpenAccess, oaPdfUrl }: { isOpenAccess: boolean; oaPdfUrl: string | null }) {
  if (isOpenAccess && oaPdfUrl) return <Badge tone="oa">Open access · PDF</Badge>;
  if (isOpenAccess) return <Badge tone="oa">Open access</Badge>;
  return <Badge tone="paywall">Available via publisher or library</Badge>;
}

const SOURCE_LABELS: Record<string, string> = {
  openalex: "OpenAlex",
  semantic_scholar: "Semantic Scholar",
  unpaywall: "Unpaywall",
};

export function sourceLabel(source: string) {
  return SOURCE_LABELS[source] ?? source;
}

/** A PDF link only ever appears for open-access papers with a legitimate host URL. */
export function PaperLinkButtons({ paper }: { paper: PaperLinks }) {
  return (
    <div className="flex flex-wrap gap-2">
      {paper.isOpenAccess && paper.oaPdfUrl && (
        <a href={paper.oaPdfUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("primary")}>
          Open PDF
          <ExternalIcon className="size-3.5" />
        </a>
      )}
      {paper.landingUrl && (
        <a href={paper.landingUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
          {paper.isOpenAccess ? "View at source" : "View at publisher"}
          <ExternalIcon className="size-3.5" />
        </a>
      )}
      {paper.doi && (
        <a href={doiUrl(paper.doi)} target="_blank" rel="noopener noreferrer" className={buttonClass("ghost")}>
          doi:{paper.doi}
        </a>
      )}
    </div>
  );
}
