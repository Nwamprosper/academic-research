import Link from "next/link";
import { BILLING_HREF, PRICING_HREF } from "@/lib/billing/links";
import { BILLING_COPY } from "@/lib/copy/billing";
import { AlertIcon } from "./icons";
import { buttonClass } from "./ui";

export type PlanNotice = { kind: "grace" | "lapsed"; date: string };

const B = BILLING_COPY.banners;

/** A failed monthly renewal (grace) or an ended plan (view only), shown under the header on every page. */
export function PlanBanner({ notice }: { notice: PlanNotice }) {
  return (
    <div role="status" className="relative z-10 mx-4 mb-2 rounded-2xl border border-danger/30 bg-danger-bg px-3 py-2.5 sm:mx-6 sm:px-4">
      <div className="flex flex-wrap items-center gap-3">
        <AlertIcon className="size-4.5 shrink-0 text-danger" />
        <p className="min-w-0 flex-1 text-sm leading-snug text-ink">{notice.kind === "grace" ? B.grace(notice.date) : B.lapsed(notice.date)}</p>
        {notice.kind === "grace" ? (
          <Link href={BILLING_HREF} className={buttonClass("secondary", "sm", "shrink-0")}>
            {B.updateCard}
          </Link>
        ) : (
          <Link href={PRICING_HREF} className={buttonClass("primary", "sm", "shrink-0")}>
            {B.choosePlan}
          </Link>
        )}
      </div>
    </div>
  );
}
