import { GroupPool } from "@/components/group-pool";
import { PageHeader } from "@/components/ui/page-header";
import { HelpHint } from "@/components/help/help-hint";
import { PhoneVerify } from "@/components/phone-verify";
import { getPackages, getPricing } from "@/lib/billing/config";
import { formatMoney } from "@/lib/billing/format";
import { groupSeatPrice } from "@/lib/billing/quote";
import { BILLING_COPY, packageName } from "@/lib/copy/billing";
import { db } from "@/lib/db";
import { myGroups, poolGroups } from "@/lib/groups/service";
import { maskPhone } from "@/lib/phone/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: BILLING_COPY.groups.title };

const G = BILLING_COPY.groups;

/** Group Pool: anonymous open groups, creating or joining one, and the user's own groups. */
export default async function GroupsPage() {
  const user = await requireUser();
  const [packages, pricing, cards, mine, account] = await Promise.all([
    getPackages({ kind: "package", currency: "NGN" }),
    getPricing(),
    poolGroups(),
    myGroups(user.id),
    db.user.findUnique({ where: { id: user.id }, select: { phoneVerifiedAt: true, phone: true } }),
  ]);
  const seatPrice = new Map(packages.map((p) => [p.id, formatMoney(groupSeatPrice(p.priceMinor, pricing), p.currency)]));
  const phoneVerified = Boolean(account?.phoneVerifiedAt);
  const again = account?.phone ? maskPhone(account.phone) : null;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
      <PageHeader title={G.title} hint={<HelpHint slug="group-pool" />} subtitle={G.subtitle} back={{ href: "/account", label: BILLING_COPY.page.back }} className="mb-0" />
      {!phoneVerified && (
        <div className="mt-6">
          <PhoneVerify again={again} />
        </div>
      )}
      <div className="mt-6">
        <GroupPool
          canJoin={phoneVerified}
          packages={packages.map((p) => ({ id: p.id, name: packageName(p.id), seatPrice: seatPrice.get(p.id) ?? "" }))}
          cards={cards
            .filter((c) => seatPrice.has(c.packageId))
            .map((c) => ({
              code: c.code,
              packageName: packageName(c.packageId),
              seatPrice: seatPrice.get(c.packageId) ?? "",
              paidCount: c.paidCount,
              min: c.min,
              max: c.max,
              createdAt: c.createdAt,
              expiresAt: c.expiresAt,
            }))}
          mine={mine.map((g) => ({ code: g.code, packageName: packageName(g.packageId), status: g.status, phase: g.phase, paidCount: g.paidCount, min: g.min }))}
        />
      </div>
    </div>
  );
}
