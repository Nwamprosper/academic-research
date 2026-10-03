import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { formatBytes, type StorageSummary } from "@/lib/uploads/kinds";
import { cx } from "./ui";

/** File storage used against the plan quota (Files header and account page). */
export function StorageBar({ storage, className }: { storage: StorageSummary; className?: string }) {
  const share = storage.quotaBytes > 0 ? Math.min(1, storage.usedBytes / storage.quotaBytes) : 0;
  const tone = share >= 0.9 ? "bg-meter-low" : share >= 0.7 ? "bg-meter-warn" : "bg-meter-good";
  const label = UPLOADS_COPY.storage(formatBytes(storage.usedBytes), formatBytes(storage.quotaBytes));
  return (
    <div className={cx("min-w-0", className)}>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-semibold text-ink">{UPLOADS_COPY.storageLabel}</span>
        <span className="tabular-nums text-muted">{label}</span>
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken"
        role="meter"
        aria-label={UPLOADS_COPY.storageLabel}
        aria-valuemin={0}
        aria-valuemax={storage.quotaBytes}
        aria-valuenow={Math.min(storage.usedBytes, storage.quotaBytes)}
        aria-valuetext={label}
      >
        <div className={cx("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", tone)} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
