import "server-only";
import { formatResetDate } from "@/lib/billing/format";
import { LEGAL_COPY, type NoticeDoc } from "@/lib/copy/legal";
import { db } from "@/lib/db";
import { emailConfigured, sendPlainEmailBatch } from "@/lib/email";

/** Recipients per Resend batch request, and per daily run (the notice period leaves room for many runs). */
const BATCH = 100;
const MAX_PER_RUN = 2_000;

const appUrl = () => (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");

/**
 * Daily: emails every user with an address about the scheduled material versions they have not been told
 * about yet, in one email per user listing each changed document. Each user is emailed once per version.
 */
export async function sendLegalNotices(now = new Date()): Promise<{ sent: number; failed: number; skipped: number }> {
  const docs = await db.legalDocument.findMany({
    where: { status: "scheduled", material: true, effectiveAt: { gt: now } },
    select: { id: true, type: true, version: true, summary: true, changeLog: true, effectiveAt: true },
    orderBy: { type: "desc" },
  });
  if (!docs.length) return { sent: 0, failed: 0, skipped: 0 };
  const ids = docs.map((d) => d.id);

  let sent = 0;
  let failed = 0;
  while (sent + failed < MAX_PER_RUN) {
    const users = await db.user.findMany({
      where: { email: { not: null }, OR: ids.map((id) => ({ legalNotices: { none: { documentId: id } } })) },
      select: { id: true, email: true, name: true, legalNotices: { where: { documentId: { in: ids } }, select: { documentId: true } } },
      orderBy: { id: "asc" },
      take: BATCH,
    });
    if (!users.length) break;
    if (!emailConfigured()) return { sent, failed, skipped: users.length };

    const batch = users.map((u) => {
      const told = new Set(u.legalNotices.map((n) => n.documentId));
      const due = docs.filter((d) => !told.has(d.id));
      const date = formatResetDate(new Date(Math.min(...due.map((d) => d.effectiveAt.getTime()))).toISOString());
      const notice: NoticeDoc[] = due.map((d) => ({ type: d.type, version: d.version, summary: d.summary, changeLog: d.changeLog }));
      return {
        userId: u.id,
        docIds: due.map((d) => d.id),
        message: {
          to: u.email!,
          subject: LEGAL_COPY.notice.subject(due.map((d) => d.type)),
          text: LEGAL_COPY.notice.body(u.name, notice, date, due.map((d) => `${appUrl()}/${d.type}#upcoming`)),
        },
      };
    });
    try {
      await sendPlainEmailBatch(batch.map((b) => b.message));
      await db.legalNotice.createMany({
        data: batch.flatMap((b) => b.docIds.map((documentId) => ({ documentId, userId: b.userId, sentAt: now }))),
        skipDuplicates: true,
      });
      sent += batch.length;
    } catch (error) {
      failed += batch.length;
      console.error(JSON.stringify({ event: "legal.notice_failed", count: batch.length, error: error instanceof Error ? error.name : "UnknownError" }));
      break;
    }
  }
  return { sent, failed, skipped: 0 };
}

/** Daily: scheduled versions whose date has come become active, and the version they replace retires. */
export async function activateScheduledLegal(now = new Date()): Promise<{ activated: number }> {
  const due = await db.legalDocument.findMany({
    where: { status: "scheduled", effectiveAt: { lte: now } },
    select: { id: true, type: true, version: true, effectiveAt: true },
    orderBy: { effectiveAt: "desc" },
  });
  let activated = 0;
  for (const type of new Set(due.map((d) => d.type))) {
    const [latest, ...older] = due.filter((d) => d.type === type);
    await db.$transaction(async (tx) => {
      await tx.legalDocument.updateMany({ where: { type, status: "active" }, data: { status: "retired" } });
      if (older.length) await tx.legalDocument.updateMany({ where: { id: { in: older.map((d) => d.id) } }, data: { status: "retired" } });
      await tx.legalDocument.update({ where: { id: latest.id }, data: { status: "active" } });
    });
    activated++;
    console.info(JSON.stringify({ event: "legal.activated", type, version: latest.version }));
  }
  return { activated };
}

/** The published version of `type` that is waiting for its effective date, if any. */
export async function scheduledDocument(type: "terms" | "privacy") {
  return db.legalDocument.findFirst({ where: { type, status: "scheduled" }, orderBy: { effectiveAt: "asc" } });
}
