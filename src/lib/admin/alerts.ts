import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { fulfilOrder } from "@/lib/billing/fulfil";
import { getPricing } from "@/lib/billing/config";
import { spendState } from "@/lib/billing/spend-cap";
import { db } from "@/lib/db";
import { emailConfigured, sendPlainEmail } from "@/lib/email";
import { adminEmails, type AdminUser } from "./access";
import { burnSpike, dedupeDecision, errorRateHigh, renewalsRising, spendSeverity, verificationLow, type AlertInput } from "./alert-rules";
import { recordAudit } from "./audit";
import { totalsFor } from "./metrics";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const LIGHT_EVERY_MS = 5 * 60_000;
let lastLightRun = 0;

function appUrl() {
  return (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
}

async function emailOwner(title: string, data?: Record<string, unknown>) {
  if (!emailConfigured()) return false;
  const lines = [title, "", ...(data ? Object.entries(data).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`) : []), "", `${appUrl()}/admin/alerts`];
  let sent = false;
  for (const to of adminEmails()) {
    await sendPlainEmail(to, `Critical alert: ${title}`, lines.join("\n"))
      .then(() => (sent = true))
      .catch(() => {});
  }
  return sent;
}

/** Raises (or refreshes) one alert per dedupe key. Critical alerts are emailed to the owner once. */
export async function raiseAlert(input: AlertInput): Promise<"create" | "refresh" | "reopen" | "quiet"> {
  const existing = await db.adminAlert.findFirst({
    where: { dedupeKey: input.dedupeKey, status: { in: ["open", "snoozed"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, severity: true, snoozedUntil: true, emailedAt: true },
  });
  const now = new Date();
  const decision = dedupeDecision(existing, input, now);
  const data = (input.data ?? {}) as Prisma.InputJsonValue;
  let id = existing?.id;
  let emailedAt = existing?.emailedAt ?? null;
  if (decision === "create") {
    const row = await db.adminAlert.create({ data: { type: input.type, severity: input.severity, title: input.title, dedupeKey: input.dedupeKey, data } });
    id = row.id;
    emailedAt = null;
  } else if (decision === "refresh" || decision === "reopen") {
    await db.adminAlert.update({
      where: { id: existing!.id },
      data: { severity: input.severity, title: input.title, data, ...(decision === "reopen" ? { status: "open", snoozedUntil: null } : {}) },
    });
  }
  if (decision !== "quiet" && input.severity === "critical" && !emailedAt && id) {
    if (await emailOwner(input.title, input.data)) await db.adminAlert.update({ where: { id }, data: { emailedAt: now } });
  }
  return decision;
}

/** Resolves open alerts whose condition has cleared (keys with the prefix that were not raised this run). */
async function clearStale(prefix: string, active: string[]) {
  await db.adminAlert.updateMany({
    where: { dedupeKey: { startsWith: prefix, notIn: active }, status: { in: ["open", "snoozed"] } },
    data: { status: "resolved", resolvedAt: new Date(), resolvedBy: "system" },
  });
}

type Check = { prefix: string; run: () => Promise<AlertInput[]> };

function checks(): Check[] {
  return [
    {
      prefix: "margin",
      run: async () => {
        const rules = await getPricing();
        const now = new Date();
        const t = await totalsFor(new Date(now.getTime() - 7 * DAY), now);
        if (t.revenueKobo <= 0 || t.marginPct == null || t.marginPct >= rules.marginTargetPct) return [];
        return [{ type: "margin", severity: t.marginPct < 0 ? "critical" : "warning", title: `Gross margin over 7 days is ${Math.round(t.marginPct)}% (target ${rules.marginTargetPct}%)`, dedupeKey: "margin:7d", data: { marginPct: t.marginPct } }];
      },
    },
    {
      prefix: "spend",
      run: async () => {
        const s = await spendState(true);
        const out: AlertInput[] = [];
        for (const [name, w] of [["daily", s.daily], ["monthly", s.monthly]] as const) {
          const severity = spendSeverity(w.pct);
          if (severity) out.push({ type: "spend", severity, title: `Model spend is at ${w.pct}% of the ${name} cap ($${w.spentUsd.toFixed(2)} of $${w.capUsd})`, dedupeKey: `spend:${name}`, data: { ...w, action: s.action } });
        }
        return out;
      },
    },
    {
      prefix: "group",
      run: async () => {
        const held = await db.group.findMany({ where: { flagged: true, reviewedAt: null, status: { not: "expired" } }, select: { id: true, code: true, flagReason: true }, take: 20 });
        return held.map((g) => ({ type: "group", severity: "warning" as const, title: `Group ${g.code} is held for review`, dedupeKey: `group:${g.id}`, data: { groupId: g.id, reasons: g.flagReason } }));
      },
    },
    {
      prefix: "unfulfilled",
      run: async () => {
        const due = await db.order.findMany({ where: { status: "paid", fulfilledAt: null, paidAt: { lt: new Date(Date.now() - 10 * 60_000) } }, select: { id: true }, take: 20 });
        const out: AlertInput[] = [];
        for (const o of due) {
          const key = `unfulfilled:${o.id}`;
          const tried = await db.adminAlert.findFirst({ where: { dedupeKey: key }, select: { id: true } });
          if (!tried) {
            const ok = await fulfilOrder(o.id).catch(() => null);
            if (ok) continue;
          }
          out.push({ type: "payment", severity: "critical", title: `Order ${o.id} was paid but not delivered`, dedupeKey: key, data: { orderId: o.id } });
        }
        return out;
      },
    },
    {
      prefix: "verification",
      run: async () => {
        const since = new Date(Date.now() - DAY);
        const [flagged, finished] = await Promise.all([
          db.generation.count({ where: { status: "flagged", createdAt: { gte: since } } }),
          db.generation.count({ where: { status: { in: ["complete", "flagged"] }, createdAt: { gte: since } } }),
        ]);
        return verificationLow(flagged, finished) ? [{ type: "quality", severity: "warning", title: `${Math.round((flagged / finished) * 100)}% of documents in the last day failed the reference check`, dedupeKey: "verification:24h", data: { flagged, finished } }] : [];
      },
    },
    {
      prefix: "errors",
      run: async () => {
        const since = new Date(Date.now() - HOUR);
        const [failed, total] = await Promise.all([db.generation.count({ where: { status: "failed", createdAt: { gte: since } } }), db.generation.count({ where: { createdAt: { gte: since } } })]);
        return errorRateHigh(failed, total) ? [{ type: "provider", severity: failed / total > 0.5 ? "critical" : "warning", title: `${failed} of ${total} writing runs failed in the last hour`, dedupeKey: "errors:1h", data: { failed, total } }] : [];
      },
    },
    {
      prefix: "burn",
      run: async () => {
        const now = Date.now();
        const [hour, week] = await Promise.all([
          db.coinLedger.aggregate({ where: { reason: "spend", createdAt: { gte: new Date(now - HOUR) } }, _sum: { coins: true } }),
          db.coinLedger.aggregate({ where: { reason: "spend", createdAt: { gte: new Date(now - 7 * DAY) } }, _sum: { coins: true } }),
        ]);
        const lastHour = Math.abs(hour._sum.coins ?? 0);
        const weekTotal = Math.abs(week._sum.coins ?? 0);
        return burnSpike(lastHour, weekTotal) ? [{ type: "coins", severity: "warning", title: `${lastHour.toLocaleString("en-GB")} coins spent in the last hour, well above normal`, dedupeKey: "burn:1h", data: { lastHour, weekTotal } }] : [];
      },
    },
    {
      prefix: "tickets",
      run: async () => {
        const old = await db.supportTicket.count({ where: { status: { in: ["new", "in_progress"] }, createdAt: { lt: new Date(Date.now() - DAY) } } });
        return old > 0 ? [{ type: "support", severity: "warning", title: `${old} support ticket${old === 1 ? "" : "s"} open for more than 24 hours`, dedupeKey: "tickets:24h", data: { count: old } }] : [];
      },
    },
    {
      prefix: "renewals",
      run: async () => {
        const now = Date.now();
        const [thisWeek, lastWeek] = await Promise.all([
          db.payment.count({ where: { purpose: "renewal", status: "failed", createdAt: { gte: new Date(now - 7 * DAY) } } }),
          db.payment.count({ where: { purpose: "renewal", status: "failed", createdAt: { gte: new Date(now - 14 * DAY), lt: new Date(now - 7 * DAY) } } }),
        ]);
        return renewalsRising(thisWeek, lastWeek) ? [{ type: "renewals", severity: "warning", title: `${thisWeek} plan renewals failed this week (${lastWeek} the week before)`, dedupeKey: "renewals:7d", data: { thisWeek, lastWeek } }] : [];
      },
    },
  ];
}

/** Runs every check; one failing check never stops the others. Returns the number of alerts raised or refreshed. */
export async function runAlertChecks(): Promise<{ raised: number; failed: string[] }> {
  let raised = 0;
  const failed: string[] = [];
  for (const check of checks()) {
    try {
      const alerts = await check.run();
      for (const a of alerts) if ((await raiseAlert(a)) !== "quiet") raised++;
      await clearStale(`${check.prefix}:`, alerts.map((a) => a.dedupeKey));
    } catch (error) {
      failed.push(check.prefix);
      console.error(JSON.stringify({ event: "admin.alert_check_failed", check: check.prefix, error: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
    }
  }
  return { raised, failed };
}

/** The lightweight run on admin page loads: at most every 5 minutes per server instance. */
export async function maybeRunAlertChecks() {
  if (Date.now() - lastLightRun < LIGHT_EVERY_MS) return;
  lastLightRun = Date.now();
  await runAlertChecks().catch(() => {});
}

const RANK: Record<string, number> = { critical: 0, warning: 1, info: 2 };

export async function listAlerts(status: "open" | "snoozed" | "resolved") {
  const rows = await db.adminAlert.findMany({ where: { status }, orderBy: { updatedAt: "desc" }, take: 100 });
  return status === "resolved" ? rows : rows.sort((a, b) => (RANK[a.severity] ?? 3) - (RANK[b.severity] ?? 3));
}

export async function resolveAlert(admin: AdminUser, id: string) {
  const updated = await db.adminAlert.updateMany({ where: { id, status: { not: "resolved" } }, data: { status: "resolved", resolvedAt: new Date(), resolvedBy: admin.email ?? admin.id } });
  if (updated.count) await recordAudit(admin, { action: "alert.resolve", targetType: "alert", targetId: id });
  return updated.count > 0;
}

export async function snoozeAlert(admin: AdminUser, id: string, hours: number) {
  if (![1, 4, 24, 72].includes(hours)) return false;
  const snoozedUntil = new Date(Date.now() + hours * HOUR);
  const updated = await db.adminAlert.updateMany({ where: { id, status: { not: "resolved" } }, data: { status: "snoozed", snoozedUntil } });
  if (updated.count) await recordAudit(admin, { action: "alert.snooze", targetType: "alert", targetId: id, after: { snoozedUntil } });
  return updated.count > 0;
}
