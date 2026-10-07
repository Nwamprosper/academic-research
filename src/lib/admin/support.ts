import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getPricing } from "@/lib/billing/config";
import { db } from "@/lib/db";
import { emailConfigured, sendPlainEmail } from "@/lib/email";
import { contextPack } from "@/lib/support/tickets";
import { firstReplyDue, isOverdue, isStatus, TICKET_CATEGORIES, type TicketStatus } from "@/lib/support/sla";
import type { AdminUser } from "./access";
import { recordAudit } from "./audit";
import { parseTraceQuery } from "./trace-query";

const PAGE = 30;

export type TicketFilter = "" | TicketStatus | "overdue" | "open";

/** The inbox: open tickets first (oldest activity first), filtered by status or category. */
export async function listTickets({ status, category, page }: { status: TicketFilter; category: string; page: number }) {
  const rules = await getPricing();
  const now = Date.now();
  const where: Prisma.SupportTicketWhereInput = {};
  if (status === "overdue") {
    Object.assign(where, {
      firstResponseAt: null,
      status: { in: ["new", "in_progress"] },
      OR: [
        { category: "payments", createdAt: { lt: new Date(now - rules.supportSlaPaymentHours * 3_600_000) } },
        { category: { not: "payments" }, createdAt: { lt: new Date(now - rules.supportSlaOtherHours * 3_600_000) } },
      ],
    });
  } else if (status === "open" || status === "") {
    where.status = { not: "resolved" };
  } else {
    where.status = status;
  }
  if ((TICKET_CATEGORIES as readonly string[]).includes(category)) where.category = category;
  const rows = await db.supportTicket.findMany({
    where,
    orderBy: [{ priority: "asc" }, { lastActivityAt: status === "resolved" ? "desc" : "asc" }],
    skip: (page - 1) * PAGE,
    take: PAGE + 1,
    select: {
      id: true,
      subject: true,
      category: true,
      status: true,
      priority: true,
      contactEmail: true,
      createdAt: true,
      lastActivityAt: true,
      firstResponseAt: true,
      conversationId: true,
      user: { select: { email: true } },
      _count: { select: { messages: true } },
    },
  });
  const counts = await db.supportTicket.groupBy({ by: ["category"], where: { status: { not: "resolved" } }, _count: { _all: true } });
  return {
    rows: rows.slice(0, PAGE).map((t) => ({ ...t, overdue: isOverdue(t, rules, new Date(now)), dueAt: firstReplyDue(t, rules) })),
    hasNext: rows.length > PAGE,
    byCategory: Object.fromEntries(counts.map((c) => [c.category, c._count._all])) as Record<string, number>,
  };
}

/** One ticket with its messages, the chat transcript, the context pack and the canned replies. */
export async function ticketDetail(id: string) {
  const ticket = await db.supportTicket.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, name: true } },
      messages: { orderBy: { createdAt: "asc" } },
      conversation: { include: { messages: { orderBy: { createdAt: "asc" }, take: 200, select: { id: true, sender: true, text: true, createdAt: true, helpful: true } } } },
    },
  });
  if (!ticket) return null;
  const [pack, canned, rules] = await Promise.all([ticket.userId ? contextPack(ticket.userId) : null, db.cannedReply.findMany({ orderBy: { sort: "asc" } }), getPricing()]);
  return { ticket, pack, canned, dueAt: firstReplyDue(ticket, rules), overdue: isOverdue(ticket, rules, new Date()) };
}

/**
 * Replies to a ticket (or adds an internal note). A visible reply sets the first-response time, appears in
 * the chat window and on /help/contact, and is emailed when email is configured.
 */
export async function replyToTicket(admin: AdminUser, ticketId: string, body: string, opts: { internal: boolean; status?: string }) {
  const text = body.trim().slice(0, 5000);
  if (!text) return { ok: false as const, error: "EMPTY" as const };
  const ticket = await db.supportTicket.findUnique({ where: { id: ticketId }, select: { id: true, subject: true, status: true, firstResponseAt: true, conversationId: true, contactEmail: true, user: { select: { email: true } } } });
  if (!ticket) return { ok: false as const, error: "MISSING" as const };
  const next = opts.status && isStatus(opts.status) ? opts.status : opts.internal ? ticket.status : ticket.status === "resolved" ? "resolved" : "waiting";
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.supportMessage.create({ data: { ticketId, authorId: admin.id, fromAdmin: true, internal: opts.internal, body: text } });
    await tx.supportTicket.update({
      where: { id: ticketId },
      data: {
        status: next,
        lastActivityAt: now,
        ...(!opts.internal && !ticket.firstResponseAt ? { firstResponseAt: now } : {}),
        ...(next === "resolved" ? { resolvedAt: now } : { resolvedAt: null }),
      },
    });
    if (!opts.internal && ticket.conversationId) {
      await tx.chatMessage.create({ data: { conversationId: ticket.conversationId, sender: "agent", text } });
      await tx.chatConversation.update({ where: { id: ticket.conversationId }, data: { lastMessageAt: now } });
    }
  });
  await recordAudit(admin, { action: opts.internal ? "ticket.note" : "ticket.reply", targetType: "ticket", targetId: ticketId, after: { status: next } });
  const to = ticket.user?.email ?? ticket.contactEmail;
  let emailed = false;
  if (!opts.internal && to && emailConfigured()) {
    const base = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
    await sendPlainEmail(to, `Re: ${ticket.subject}`, `${text}\n\nYou can reply from your Help Centre page: ${base}/help/contact`)
      .then(() => (emailed = true))
      .catch(() => {});
  }
  return { ok: true as const, emailed };
}

export async function setTicketStatus(admin: AdminUser, ticketId: string, status: string) {
  if (!isStatus(status)) return false;
  const now = new Date();
  const updated = await db.supportTicket.updateMany({ where: { id: ticketId }, data: { status, lastActivityAt: now, resolvedAt: status === "resolved" ? now : null } });
  if (updated.count) await recordAudit(admin, { action: "ticket.status", targetType: "ticket", targetId: ticketId, after: { status } });
  return updated.count > 0;
}

export async function setTicketPriority(admin: AdminUser, ticketId: string, priority: string) {
  if (priority !== "normal" && priority !== "high") return false;
  const updated = await db.supportTicket.updateMany({ where: { id: ticketId }, data: { priority } });
  if (updated.count) await recordAudit(admin, { action: "ticket.priority", targetType: "ticket", targetId: ticketId, after: { priority } });
  return updated.count > 0;
}

/** Watermark Trace: who owns an export (and everything they exported). Every lookup is audited. */
export async function traceLookup(admin: AdminUser, raw: string) {
  const { publicCode, watermarkId } = parseTraceQuery(raw);
  if (!publicCode && !watermarkId) return null;
  const exp = watermarkId
    ? await db.export.findUnique({
        where: { watermarkId },
        select: { id: true, userId: true, format: true, createdAt: true, watermarkId: true, project: { select: { id: true, title: true } }, generation: { select: { task: true } } },
      })
    : null;
  const user = await db.user.findFirst({
    where: exp ? { id: exp.userId } : { publicCode: publicCode ?? undefined },
    select: { id: true, email: true, name: true, plan: true, publicCode: true, createdAt: true, suspendedAt: true },
  });
  const paired = publicCode !== watermarkId;
  const codeMismatch = Boolean(paired && exp && publicCode && user?.publicCode && user.publicCode !== publicCode);
  const [exports, entitlements] = user
    ? await Promise.all([
        db.export.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: 50,
          select: { id: true, watermarkId: true, format: true, status: true, createdAt: true, project: { select: { title: true } } },
        }),
        db.entitlement.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, type: true, packageId: true, status: true, createdAt: true } }),
      ])
    : [[], []];
  await recordAudit(admin, { action: "trace.lookup", targetType: "export", targetId: exp?.id ?? user?.id, after: { query: raw.trim().slice(0, 60), found: Boolean(user) } });
  return { query: raw.trim(), exp, user, codeMismatch, exports, entitlements };
}
