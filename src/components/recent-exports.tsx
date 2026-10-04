import { EXPORT_COPY } from "@/lib/copy/export";
import type { ExportListItem } from "@/lib/export/queries";
import { DownloadIcon } from "./icons";

function size(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const when = (date: Date) =>
  date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

/** Stored PDF and Word exports of an output (newest first), each downloadable until it expires after 7 days. */
export function RecentExports({ exports }: { exports: ExportListItem[] }) {
  if (!exports.length) return null;
  return (
    <section aria-labelledby="recent-exports" className="rounded-2xl border border-line bg-surface px-5 py-4 shadow-soft sm:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="recent-exports" className="text-xs font-semibold uppercase tracking-wide text-muted">
          {EXPORT_COPY.recentHeading}
        </h2>
        <p className="text-xs text-faint">{EXPORT_COPY.available}</p>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {exports.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
            <span className="min-w-0 text-ink">
              <span className="font-medium">{EXPORT_COPY.formats[item.format].label}</span> <span className="text-faint">·</span>{" "}
              {EXPORT_COPY.styles[item.citationStyle]} <span className="text-faint">·</span> {when(item.createdAt)}{" "}
              <span className="text-faint">·</span> <span className="text-muted">{size(item.bytes)}</span>
              <span className="block text-xs text-faint">{EXPORT_COPY.expiresOn(when(item.expiresAt))}</span>
            </span>
            <a
              href={`/api/exports/${encodeURIComponent(item.id)}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
            >
              <DownloadIcon className="size-3.5" />
              {EXPORT_COPY.download}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
