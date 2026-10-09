import "server-only";
import { db } from "@/lib/db";
import { planTag, regionTag, type AudienceTags } from "./tags";

/** Plan and region tags for one account (null when the account no longer exists). */
export async function audienceTags(userId: string): Promise<AudienceTags | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      plan: true,
      region: true,
      subscriptions: { where: { status: { in: ["active", "attention", "cancelled"] } }, orderBy: { createdAt: "desc" }, take: 1, select: { packageId: true } },
    },
  });
  if (!user) return null;
  return { plan: planTag(user.plan, user.plan === "paid" ? (user.subscriptions[0]?.packageId ?? null) : null), region: regionTag(user.region) };
}
