import Link from "next/link";
import { notFound } from "next/navigation";
import { GroupStatus } from "@/components/group-status";
import { ArrowLeftIcon } from "@/components/icons";
import { PhoneVerify } from "@/components/phone-verify";
import { Badge, Card, cx } from "@/components/ui";
import { GROUPS_HREF } from "@/lib/billing/links";
import { BILLING_COPY, packageName } from "@/lib/copy/billing";
import { db } from "@/lib/db";
import { acceptsSeats } from "@/lib/groups/rules";
import { groupForMember } from "@/lib/groups/service";
import { maskPhone } from "@/lib/phone/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: BILLING_COPY.groups.title };

const G = BILLING_COPY.groups;
const HOUR_MS = 60 * 60 * 1000;

function hoursUntil(iso: string) {
  return Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / HOUR_MS));
}

const backClass =
  "inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]";

/** One group: progress towards the minimum and the member's next step. */
export default async function GroupPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await requireUser();
  const [group, account] = await Promise.all([
    groupForMember(user.id, decodeURIComponent(code)),
    db.user.findUnique({ where: { id: user.id }, select: { phoneVerifiedAt: true, phone: true } }),
  ]);
  if (!group) notFound();

  const phoneVerified = Boolean(account?.phoneVerifiedAt);
  const again = account?.phone ? maskPhone(account.phone) : null;
  const open = acceptsSeats(group.phase);
  const reachedMin = group.paidCount >= group.min;
  const share = Math.min(1, group.paidCount / (reachedMin ? group.max : group.min));
  const hoursLeft = hoursUntil(group.expiresAt);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <Link href={GROUPS_HREF} className={backClass}>
        <ArrowLeftIcon className="size-4" />
        {G.back}
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-bold tracking-wider sm:text-3xl">{group.code}</h1>
        <Badge tone={reachedMin ? "accent" : "neutral"}>{G.phases[group.phase] ?? group.phase}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">{packageName(group.packageId)}</p>

      <Card className="mt-6">
        <p className="text-sm font-semibold text-ink">{reachedMin ? G.filling(group.paidCount, group.max) : G.needed(group.paidCount, group.min)}</p>
        <span className="mt-3 block h-2 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
          <span className={cx("block h-full rounded-full", reachedMin ? "bg-meter-good" : "bg-accent")} style={{ width: `${share * 100}%` }} />
        </span>
        {open && <p className="mt-2 text-xs text-faint">{G.timeLeft(hoursLeft)}</p>}
      </Card>

      {!group.seat && open && !phoneVerified && (
        <div className="mt-4">
          <PhoneVerify again={again} />
        </div>
      )}

      <div className="mt-4">
        <GroupStatus
          group={{
            code: group.code,
            phase: group.phase,
            flagged: group.flagged,
            acceptsSeats: open,
            canJoin: phoneVerified,
            seat: group.seat,
            canActivate: group.canActivate,
            canConvert: group.canConvert,
          }}
        />
      </div>
    </div>
  );
}
