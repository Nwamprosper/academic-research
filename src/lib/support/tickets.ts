import "server-only";
import { adminEmails } from "@/lib/admin/access";
import { formatMoney } from "@/lib/billing/format";
import { db } from "@/lib/db";
import { emailConfigured, sendPlainEmail } from "@/lib/email";
import { audienceTags } from "@/lib/feedback/audience";
import type { ContextPack } from "./context";
import { contextSummary } from "./context";
import { isCategory, type TicketCategory } from "./sla";

/** Account context for a ticket: plan, coins, last five ledger actions, last error, groups, orders, devices. */
export async function contextPack(userId: string): Promise<ContextPack | null> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true } });
  if (!user) return null;
  const [wallet, ledger, failed, seats, orders, devices] = await Promise.all([
    db.coinWallet.findUnique({ where: { userId }, select: { balance: true, monthBalance: true } }),
    db.coinLedger.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5, select: { action: true, reason: true, coins: true, createdAt: true } }),
    db.generation.findFirst({ where: { userId, status: "failed" }, orderBy: { createdAt: "desc" }, select: { task: true, error: true, createdAt: true } }),
    db.groupSeat.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 3, select: { status: true, group: { select: { code: true, status: true, paidCount: true, flagged: true } } } }),
    db.order.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, kind: true, status: true, totalMinor: true, currency: true, createdAt: true } }),
    db.userDevice.count({ where: { userId } }),
  ]);
  return {
    plan: user.plan,
    coins: (wallet?.balance ?? 0) + (wallet?.monthBalance ?? 0),
    lastActions: ledger.map((l) => ({ action: l.action, reason: l.reason, coins: l.coins, at: l.createdAt.toISOString() })),
    lastError: failed ? { task: failed.task, error: failed.error ?? "Unknown error", at: failed.createdAt.toISOString() } : null,
    groups: seats.map((s) => ({ code: s.group.code, status: s.group.status, seatStatus: s.status, paidCount: s.group.paidCount, flagged: s.group.flagged })),
    orders: orders.map((o) => ({ id: o.id, kind: o.kind, status: o.status, amount: formatMoney(o.totalMinor, o.currency), at: o.createdAt.toISOString() })),
    devices,
  };
}

export type NewTicket = {
  userId?: string | null;
  contactEmail?: string | null;
  category: string;
  subject: string;
  body: string;
  orderReference?: string | null;
  conversationId?: string | null;
  attachments?: string[];
  priority?: "normal" | "high";
};

async function notifyOwner(ticketId: string, category: string, subject: string) {
  if (!emailConfigured()) return;
  const base = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
  for (const to of adminEmails()) {
    await sendPlainEmail(to, `New support ticket: ${subject}`, `Category: ${category}\n\nOpen it in the Support desk: ${base}/admin/support?open=${ticketId}`).catch(() => {});
  }
}

/** Opens a ticket with the user's first message and an internal note holding the context pack. */
export async function createTicket(input: NewTicket): Promise<{ id: string }> {
  const category: TicketCategory = isCategory(input.category) ? input.category : "other";
  const [pack, tags] = input.userId ? await Promise.all([contextPack(input.userId), audienceTags(input.userId).catch(() => null)]) : [null, null];
  const ticket = await db.supportTicket.create({
    data: {
      userId: input.userId ?? null,
      contactEmail: input.contactEmail?.trim().toLowerCase() || null,
      category,
      plan: tags?.plan ?? null,
      region: tags?.region ?? null,
      subject: input.subject.trim().slice(0, 160) || "Support request",
      orderReference: input.orderReference?.trim().slice(0, 80) || null,
      conversationId: input.conversationId ?? null,
      attachments: (input.attachments ?? []).slice(0, 3),
      priority: input.priority ?? (category === "payments" || category === "data_request" ? "high" : "normal"),
      messages: {
        create: [
          { authorId: input.userId ?? null, body: input.body.trim().slice(0, 5000) },
          { fromAdmin: true, internal: true, body: contextSummary(pack) },
        ],
      },
    },
    select: { id: true },
  });
  await notifyOwner(ticket.id, category, input.subject);
  return ticket;
}

/** The signed-in user's tickets with visible messages (never internal notes), newest first. */
export async function myTickets(userId: string) {
  return db.supportTicket.findMany({
    where: { userId },
    orderBy: { lastActivityAt: "desc" },
    take: 20,
    select: {
      id: true,
      subject: true,
      category: true,
      status: true,
      createdAt: true,
      lastActivityAt: true,
      messages: { where: { internal: false }, orderBy: { createdAt: "asc" }, select: { id: true, body: true, fromAdmin: true, createdAt: true } },
    },
  });
}

/** A user's follow-up on their own ticket; reopens it if it was waiting or resolved. */
export async function addUserMessage(userId: string, ticketId: string, body: string): Promise<boolean> {
  const text = body.trim().slice(0, 5000);
  if (!text) return false;
  const ticket = await db.supportTicket.findFirst({ where: { id: ticketId, userId }, select: { id: true, status: true } });
  if (!ticket) return false;
  await db.supportTicket.update({
    where: { id: ticket.id },
    data: { lastActivityAt: new Date(), status: ticket.status === "new" ? "new" : "in_progress", resolvedAt: null, messages: { create: { authorId: userId, body: text } } },
  });
  return true;
}
