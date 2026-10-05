import Link from "next/link";
import { OUTPUT_COPY } from "@/lib/copy";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { FileTextIcon, PencilIcon } from "./icons";
import { cx } from "./ui";

export type OutputItem = {
  id: string;
  title: string;
  /** e.g. "Detailed · Today, 09:14" */
  meta: string;
  status: string;
  /** Defaults to the output page; a full document links to its progress page. */
  href?: string;
  /** Overrides the output status label (full documents have their own statuses). */
  statusLabel?: string;
};

const STATUS_DOT: Record<string, string> = {
  complete: "bg-oa",
  flagged: "bg-paywall",
  failed: "bg-danger",
};

const DONE = new Set(["complete", "flagged", "failed"]);

export function OutputList({ projectId, outputs }: { projectId: string; outputs: OutputItem[] }) {
  if (outputs.length === 0) {
    return <p className="px-3 py-4 text-center text-xs leading-relaxed text-muted">{OUTPUT_COPY.listEmpty}</p>;
  }
  const finished = outputs.some((o) => o.status === "complete" || o.status === "flagged");
  return (
    <ul className="space-y-1">
      {finished && (
        <li>
          <Link
            href={`/projects/${projectId}/corrections`}
            className="group flex items-center gap-2.5 rounded-xl border border-dashed border-line-strong px-3 py-2.5 transition-colors hover:border-accent"
          >
            <PencilIcon className="size-4 shrink-0 text-faint group-hover:text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block text-[0.8125rem] font-semibold leading-snug text-ink group-hover:text-accent">{CORRECTIONS_COPY.documentsEntry}</span>
              <span className="block truncate text-[0.6875rem] text-faint">{CORRECTIONS_COPY.documentsEntryHint}</span>
            </span>
          </Link>
        </li>
      )}
      {outputs.map((output) => (
        <li key={output.id}>
          <Link
            href={output.href ?? `/projects/${projectId}/outputs/${output.id}`}
            className="group flex items-start gap-2.5 rounded-xl bg-surface px-3 py-2.5 shadow-sm ring-1 ring-line transition-colors hover:ring-line-strong"
          >
            <FileTextIcon className="mt-0.5 size-4 shrink-0 text-faint group-hover:text-accent" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[0.8125rem] font-semibold leading-snug text-ink group-hover:text-accent">
                {output.title}
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-[0.6875rem] text-faint">
                <span
                  className={cx("size-1.5 shrink-0 rounded-full", STATUS_DOT[output.status] ?? "bg-line-strong")}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {output.meta} · {output.statusLabel ?? OUTPUT_COPY.status[output.status] ?? output.status}
                </span>
              </span>
            </span>
            <span className="shrink-0 self-center rounded-full bg-accent-soft px-2.5 py-1 text-[0.6875rem] font-semibold text-accent transition-colors group-hover:bg-accent group-hover:text-white">
              {DONE.has(output.status) ? OUTPUT_COPY.open : OUTPUT_COPY.resume}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
