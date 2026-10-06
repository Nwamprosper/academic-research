import "server-only";
import { cancelSubscription } from "@/lib/billing/flutterwave/client";
import { formatResetDate } from "@/lib/billing/format";
import { endMonthlyPool, lockWallet } from "@/lib/billing/gate";
import { PRICING_HREF } from "@/lib/billing/links";
import { deletionDate, filesDeletionDue, LAPSE_RETENTION_DAYS, lapseDue, RENEWAL_WAIT_MS, RETENTION_NOTICES, retentionNoticeDue } from "@/lib/billing/payment-state";
import { db } from "@/lib/db";
import { emailConfigured, sendRetentionEmail } from "@/lib/email";
import { deleteProjectFile } from "@/lib/uploads/service";

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 200;
const LIVE = ["active", "attention", "cancelled"];

function log(event: string, detail: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ event: `cleanup.${event}`, ...detail }));
}

/**
 * International monthly plans whose grace ran out, or whose period ended a day ago without a renewal: the
 * monthly pool goes and the subscription ends. Accounts that also own a package keep the paid tier; the
 * rest become view only (uploads are kept for LAPSE_RETENTION_DAYS).
 */
export async function lapsePlans(now = new Date()): Promise<{ lapsed: number }> {
  const users = await db.user.findMany({
    where: {
      planStatus: { not: "lapsed" },
      OR: [{ planStatus: "grace", graceUntil: { lte: now } }, { planRenewsAt: { lte: new Date(now.getTime() - RENEWAL_WAIT_MS) } }],
    },
    select: { id: true, planStatus: true, planRenewsAt: true, graceUntil: true },
    take: BATCH,
  });

  let lapsed = 0;
  for (const user of users) {
    if (!lapseDue(user, now)) continue;
    const subscriptions = await db.subscription.findMany({ where: { userId: user.id, status: { in: LIVE } } });
    for (const s of subscriptions) {
      if (s.processorSubscriptionId && s.status !== "cancelled") {
        await cancelSubscription(s.processorSubscriptionId).catch((error) =>
          console.error(JSON.stringify({ event: "cleanup.cancel_failed", error: error instanceof Error ? error.message : "UnknownError" })),
        );
      }
    }
    const kept = await db.$transaction(async (tx) => {
      if (subscriptions.length) {
        await tx.subscription.updateMany({ where: { id: { in: subscriptions.map((s) => s.id) } }, data: { status: "expired" } });
        await tx.entitlement.updateMany({ where: { subscriptionId: { in: subscriptions.map((s) => s.id) }, status: "active" }, data: { status: "expired" } });
      }
      await lockWallet(tx, user.id);
      await endMonthlyPool(tx, user.id);
      const owned = await tx.entitlement.findFirst({ where: { userId: user.id, status: "active", type: { in: ["package", "group_seat"] } }, select: { id: true } });
      await tx.user.update({
        where: { id: user.id },
        data: owned
          ? { plan: "paid", planStatus: "active", planRenewsAt: null, graceUntil: null }
          : { plan: "free", planStatus: "lapsed", lapsedAt: now, planRenewsAt: null, graceUntil: null, retentionNotice: null },
      });
      return Boolean(owned);
    });
    lapsed++;
    log("plan_lapsed", { userId: user.id, keptPackage: kept });
  }
  return { lapsed };
}

/** Emails lapsed users 30 and 7 days before their uploads are deleted (each warning once). */
export async function sendRetentionWarnings(now = new Date()): Promise<{ sent: number; failed: number; skipped: number }> {
  const firstNotice = Math.max(...RETENTION_NOTICES);
  const users = await db.user.findMany({
    where: {
      planStatus: "lapsed",
      email: { not: null },
      lapsedAt: { lte: new Date(now.getTime() - (LAPSE_RETENTION_DAYS - firstNotice) * DAY_MS) },
    },
    select: { id: true, email: true, lapsedAt: true, retentionNotice: true },
    take: BATCH,
  });

  const due = users.flatMap((user) => {
    const notice = user.lapsedAt ? retentionNoticeDue(user.lapsedAt, user.retentionNotice, now) : null;
    return notice != null && user.email && user.lapsedAt ? [{ ...user, email: user.email, lapsedAt: user.lapsedAt, notice }] : [];
  });
  if (!due.length) return { sent: 0, failed: 0, skipped: 0 };
  if (!emailConfigured()) return { sent: 0, failed: 0, skipped: due.length };

  const pricingUrl = `${(process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "")}${PRICING_HREF}`;
  let sent = 0;
  let failed = 0;
  for (const user of due) {
    try {
      await sendRetentionEmail(user.email, user.notice, formatResetDate(deletionDate(user.lapsedAt).toISOString()), pricingUrl);
      await db.user.update({ where: { id: user.id }, data: { retentionNotice: user.notice } });
      sent++;
    } catch (error) {
      failed++;
      console.error(JSON.stringify({ event: "cleanup.retention_email_failed", userId: user.id, error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  return { sent, failed, skipped: 0 };
}

/** Day 60 after a lapse: uploaded files are deleted (projects, saved papers and documents stay). */
export async function deleteLapsedFiles(now = new Date()): Promise<{ deleted: number; users: number }> {
  const users = await db.user.findMany({
    where: { planStatus: "lapsed", lapsedAt: { lte: new Date(now.getTime() - LAPSE_RETENTION_DAYS * DAY_MS) } },
    select: { id: true, lapsedAt: true },
    take: BATCH,
  });

  let deleted = 0;
  let touched = 0;
  for (const user of users) {
    if (!user.lapsedAt || !filesDeletionDue(user.lapsedAt, now)) continue;
    if (deleted >= BATCH) break;
    const files = await db.projectFile.findMany({ where: { userId: user.id }, select: { id: true }, take: BATCH - deleted });
    if (!files.length) continue;
    touched++;
    for (const file of files) {
      if (await deleteProjectFile(user.id, file.id)) deleted++;
    }
    log("lapsed_files_deleted", { userId: user.id, files: files.length });
  }
  return { deleted, users: touched };
}
