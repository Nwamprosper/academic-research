import Link from "next/link";
import { BILLING_HREF, PRICING_HREF } from "@/lib/billing/links";
import { packageName } from "@/lib/copy/billing";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { db } from "@/lib/db";

const C = DASHBOARD_COPY.packages;
const OWNED_TYPES = ["package", "group_seat", "subscription"];

/** One line under the quick actions: the packages the student owns, or a way to see them. */
export async function OwnedPackages({ userId }: { userId: string }) {
  const rows = await db.entitlement.findMany({
    where: { userId, status: "active", type: { in: OWNED_TYPES } },
    orderBy: { createdAt: "asc" },
    select: { packageId: true },
    take: 12,
  });
  const names = [...new Set(rows.map((r) => packageName(r.packageId)))];
  const linkClass = "font-semibold text-accent-ink underline-offset-2 hover:underline";

  return (
    <p className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted">
      <span className="font-medium text-faint">{C.label}:</span>
      {names.length ? (
        names.map((name) => (
          <span key={name} className="rounded-full bg-coin-tint px-2 py-0.5 font-semibold text-coin-ink">
            {name}
          </span>
        ))
      ) : (
        <span>{C.none}</span>
      )}
      <Link href={names.length ? BILLING_HREF : PRICING_HREF} className={linkClass}>
        {names.length ? C.billing : C.see}
      </Link>
    </p>
  );
}
