import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { getPricing } from "@/lib/billing/config";
import { db } from "@/lib/db";

export const ANONYMISED_TEXT = "[Removed after the retention period]";

/** Nightly: chats older than the retention period lose their owner and message text. */
export async function anonymiseOldChats(now: Date): Promise<Record<string, number>> {
  const months = (await getPricing()).chatRetentionMonths;
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - months);
  const old = await db.chatConversation.findMany({
    where: { lastMessageAt: { lt: cutoff }, OR: [{ userId: { not: null } }, { visitorId: { not: null } }] },
    select: { id: true },
    take: 500,
  });
  if (!old.length) return { anonymised: 0 };
  const ids = old.map((c) => c.id);
  await db.$transaction([
    db.chatMessage.updateMany({ where: { conversationId: { in: ids } }, data: { text: ANONYMISED_TEXT, toolCalls: Prisma.DbNull } }),
    db.chatConversation.updateMany({ where: { id: { in: ids } }, data: { userId: null, visitorId: null, status: "closed" } }),
  ]);
  return { anonymised: ids.length };
}
