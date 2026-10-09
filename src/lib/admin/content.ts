import "server-only";
import { db } from "@/lib/db";
import { HELP_CATEGORIES } from "@/lib/help/articles";
import { publishOutcome } from "@/lib/legal/schedule";
import { recordAudit } from "./audit";

type Admin = { id: string; email: string | null };

export const CONTENT_TABS = ["legal", "consents", "articles", "faq", "chats", "unanswered"] as const;
export type ContentTab = (typeof CONTENT_TABS)[number];
export const CHAT_FILTERS = ["", "thumbs_down", "handover", "unanswered"] as const;
export type ChatFilter = (typeof CHAT_FILTERS)[number];

const PAGE = 25;
/** Unpublished legal versions are stored with this status. */
const UNPUBLISHED = "draft";

// Legal documents

export async function legalVersions() {
  return db.legalDocument.findMany({ orderBy: [{ type: "asc" }, { createdAt: "desc" }] });
}

export async function legalVersion(id: string) {
  return db.legalDocument.findUnique({ where: { id } });
}

export type LegalInput = { id?: string; type: string; version: string; summary: string; body: string; changeLog: string; material: boolean; effectiveAt: Date };

/** Creates or updates an unpublished version. Published and retired versions are never edited. */
export async function saveLegal(admin: Admin, input: LegalInput): Promise<{ ok: true; id: string } | { ok: false; error: "INVALID" | "VERSION" | "LOCKED" }> {
  if ((input.type !== "terms" && input.type !== "privacy") || !input.version || !input.summary || !input.body || Number.isNaN(input.effectiveAt.getTime())) {
    return { ok: false, error: "INVALID" };
  }
  const clash = await db.legalDocument.findFirst({ where: { type: input.type, version: input.version, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (clash) return { ok: false, error: "VERSION" };
  const data = { type: input.type, version: input.version, summary: input.summary, body: input.body, changeLog: input.changeLog, material: input.material, effectiveAt: input.effectiveAt };
  if (input.id) {
    const current = await db.legalDocument.findUnique({ where: { id: input.id }, select: { status: true } });
    if (!current || current.status !== UNPUBLISHED) return { ok: false, error: "LOCKED" };
    await db.legalDocument.update({ where: { id: input.id }, data });
    await recordAudit(admin, { action: "legal.save", targetType: "legal", targetId: input.id, after: { type: input.type, version: input.version } });
    return { ok: true, id: input.id };
  }
  const row = await db.legalDocument.create({ data: { ...data, status: UNPUBLISHED }, select: { id: true } });
  await recordAudit(admin, { action: "legal.create", targetType: "legal", targetId: row.id, after: { type: input.type, version: input.version } });
  return { ok: true, id: row.id };
}

export type PublishResult = { ok: true; status: "active" | "scheduled" } | { ok: false; error: "LOCKED" } | { ok: false; error: "NOTICE"; earliest: Date };

/**
 * Publishes an unpublished version. Dated today or earlier, it goes live now and the previous version of
 * that type retires; dated later, it is scheduled and goes live on its date (`activateScheduledLegal`).
 * A material change to a live document must be dated at least 14 days ahead, and users are emailed about it
 * straight away (`sendLegalNotices`, repeated daily for anyone not reached yet).
 */
export async function publishLegal(admin: Admin, id: string, reason: string, now = new Date()): Promise<PublishResult> {
  const doc = await db.legalDocument.findUnique({ where: { id }, select: { id: true, type: true, version: true, status: true, material: true, effectiveAt: true } });
  if (!doc || doc.status !== UNPUBLISHED) return { ok: false, error: "LOCKED" };
  const live = await db.legalDocument.count({ where: { type: doc.type, status: "active" } });
  const outcome = publishOutcome(doc, live > 0, now);
  if (!outcome.ok) return outcome;

  await db.$transaction(async (tx) => {
    const previous = await tx.legalDocument.findMany({ where: { type: doc.type, status: { in: ["active", "scheduled"] } }, select: { id: true, version: true, status: true } });
    if (outcome.status === "active") {
      await tx.legalDocument.updateMany({ where: { type: doc.type, status: { in: ["active", "scheduled"] } }, data: { status: "retired" } });
    } else {
      await tx.legalDocument.updateMany({ where: { type: doc.type, status: "scheduled" }, data: { status: "retired" } });
    }
    await tx.legalDocument.update({ where: { id }, data: { status: outcome.status, publishedAt: now } });
    await recordAudit(
      admin,
      {
        action: "legal.publish",
        targetType: "legal",
        targetId: id,
        before: { live: previous.map((p) => `${p.version} (${p.status})`) },
        after: { version: doc.version, material: doc.material, status: outcome.status, effectiveAt: doc.effectiveAt.toISOString() },
        reason,
      },
      tx,
    );
  });

  if (outcome.status === "scheduled" && doc.material) {
    const { sendLegalNotices } = await import("@/lib/legal/notice");
    await sendLegalNotices(now).catch((error) => console.error(JSON.stringify({ event: "legal.notice_failed", error: error instanceof Error ? error.name : "UnknownError" })));
  }
  return outcome;
}

/** Withdraws an unpublished or scheduled version. Live versions retire only when the next version takes effect. */
export async function retireLegal(admin: Admin, id: string, reason: string): Promise<boolean> {
  const doc = await db.legalDocument.findUnique({ where: { id }, select: { id: true, status: true, version: true } });
  if (!doc || (doc.status !== UNPUBLISHED && doc.status !== "scheduled")) return false;
  await db.legalDocument.update({ where: { id }, data: { status: "retired" } });
  await recordAudit(admin, { action: "legal.retire", targetType: "legal", targetId: id, after: { version: doc.version }, reason });
  return true;
}

// Consent report

export async function consentReport(page: number) {
  const [rows, byVersion] = await Promise.all([
    db.consentRecord.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE + 1 }),
    db.consentRecord.groupBy({ by: ["documentType", "version", "method"], _count: { _all: true } }),
  ]);
  const users = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, email: true } });
  const email = new Map(users.map((u) => [u.id, u.email]));
  return {
    rows: rows.slice(0, PAGE).map((r) => ({ ...r, email: email.get(r.userId) ?? null })),
    hasNext: rows.length > PAGE,
    byVersion: byVersion.map((g) => ({ type: g.documentType, version: g.version, method: g.method, count: g._count._all })).sort((a, b) => a.type.localeCompare(b.type) || b.version.localeCompare(a.version)),
  };
}

// Help articles and FAQ

export async function helpArticles(category: string) {
  return db.helpArticle.findMany({
    where: category ? { category } : {},
    orderBy: [{ category: "asc" }, { title: "asc" }],
    select: { id: true, slug: true, category: true, title: true, published: true, version: true, helpfulCount: true, notHelpfulCount: true, updatedAt: true },
  });
}

export async function helpArticle(id: string) {
  return db.helpArticle.findUnique({ where: { id } });
}

export type ArticleInput = { id?: string; slug: string; category: string; title: string; answer: string; body: string; related: string[]; published: boolean };

export async function saveArticle(admin: Admin, input: ArticleInput): Promise<{ ok: true; id: string } | { ok: false; error: "INVALID" | "SLUG" }> {
  const slug = input.slug.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (!slug || !input.title || !input.answer || !HELP_CATEGORIES.some((c) => c.id === input.category)) return { ok: false, error: "INVALID" };
  const clash = await db.helpArticle.findFirst({ where: { slug, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (clash) return { ok: false, error: "SLUG" };
  const data = { slug, category: input.category, title: input.title, answer: input.answer, body: input.body, related: input.related.slice(0, 6), published: input.published };
  const row = input.id
    ? await db.helpArticle.update({ where: { id: input.id }, data: { ...data, version: { increment: 1 } }, select: { id: true } })
    : await db.helpArticle.create({ data, select: { id: true } });
  await recordAudit(admin, { action: input.id ? "help.article_save" : "help.article_create", targetType: "help_article", targetId: row.id, after: { slug, published: input.published } });
  return { ok: true, id: row.id };
}

export async function faqItems() {
  return db.faqItem.findMany({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
}

export async function saveFaq(admin: Admin, input: { id?: string; question: string; answer: string; sort: number; status: string }): Promise<boolean> {
  if (!input.question || !input.answer) return false;
  const data = { question: input.question, answer: input.answer, sort: Number.isFinite(input.sort) ? input.sort : 0, status: input.status === "hidden" ? "hidden" : "published" };
  const row = input.id ? await db.faqItem.update({ where: { id: input.id }, data, select: { id: true } }) : await db.faqItem.create({ data, select: { id: true } });
  await recordAudit(admin, { action: input.id ? "help.faq_save" : "help.faq_create", targetType: "faq", targetId: row.id, after: { status: data.status } });
  return true;
}

export async function deleteFaq(admin: Admin, id: string): Promise<boolean> {
  const { count } = await db.faqItem.deleteMany({ where: { id } });
  if (count) await recordAudit(admin, { action: "help.faq_delete", targetType: "faq", targetId: id });
  return count > 0;
}

// Chat transcripts

function chatWhere(filter: ChatFilter) {
  switch (filter) {
    case "thumbs_down":
      return { messages: { some: { helpful: false } } };
    case "handover":
      return { handoverReason: { not: null } };
    case "unanswered":
      return { unanswered: true };
    default:
      return {};
  }
}

export async function chatList(filter: ChatFilter, page: number) {
  const rows = await db.chatConversation.findMany({
    where: chatWhere(filter),
    orderBy: { lastMessageAt: "desc" },
    skip: (page - 1) * PAGE,
    take: PAGE + 1,
    select: {
      id: true,
      userId: true,
      status: true,
      handoverReason: true,
      satisfaction: true,
      unanswered: true,
      lastMessageAt: true,
      ticket: { select: { id: true } },
      _count: { select: { messages: true } },
    },
  });
  const downs = await db.chatMessage.groupBy({ by: ["conversationId"], where: { conversationId: { in: rows.map((r) => r.id) }, helpful: false }, _count: { _all: true } });
  const downBy = new Map(downs.map((d) => [d.conversationId, d._count._all]));
  return { rows: rows.slice(0, PAGE).map((r) => ({ ...r, thumbsDown: downBy.get(r.id) ?? 0 })), hasNext: rows.length > PAGE };
}

export async function chatTranscript(id: string) {
  return db.chatConversation.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      visitorId: true,
      status: true,
      handoverReason: true,
      satisfaction: true,
      createdAt: true,
      ticket: { select: { id: true } },
      messages: { orderBy: { createdAt: "asc" }, select: { id: true, sender: true, text: true, helpful: true, noAnswer: true, snapshotId: true, createdAt: true } },
    },
  });
}

/** Questions the assistant could not answer: each "no answer" reply with the user's message before it. */
export async function unansweredQuestions(limit = 60) {
  const replies = await db.chatMessage.findMany({
    where: { sender: "assistant", noAnswer: true },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, conversationId: true, createdAt: true },
  });
  if (!replies.length) return [];
  const questions = await db.chatMessage.findMany({
    where: { conversationId: { in: [...new Set(replies.map((r) => r.conversationId))] }, sender: "user" },
    orderBy: { createdAt: "asc" },
    select: { conversationId: true, text: true, createdAt: true },
  });
  return replies.map((r) => {
    const before = questions.filter((q) => q.conversationId === r.conversationId && q.createdAt <= r.createdAt);
    return { id: r.id, conversationId: r.conversationId, at: r.createdAt, question: before[before.length - 1]?.text ?? "" };
  });
}
