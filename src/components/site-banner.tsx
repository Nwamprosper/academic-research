import Link from "next/link";
import { cx } from "@/components/ui";
import type { ActiveBanner } from "@/lib/banner";

const TONES: Record<string, string> = {
  info: "bg-accent-soft text-accent-ink",
  warning: "bg-paywall-bg text-paywall",
  critical: "bg-danger-bg text-danger",
};

/** The known-issues banner, shown to everyone while an administrator keeps it active. */
export function SiteBanner({ banner }: { banner: ActiveBanner }) {
  return (
    <div role="status" className={cx("px-4 py-2 text-sm sm:px-6", TONES[banner.tone] ?? TONES.info)}>
      {banner.message}{" "}
      <Link href="/status" className="font-semibold underline">
        Status
      </Link>
    </div>
  );
}
