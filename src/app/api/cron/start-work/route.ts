import { isAuthorisedCron } from "@/lib/cleanup";
import { db } from "@/lib/db";
import { sendEmailOnce } from "@/lib/email/send";

export const runtime = "nodejs";
export const maxDuration = 60;

const BATCH = 50;

/** Hourly (vercel.json cron): the start-work nudge for accounts over 24h old with no project, once each. */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorisedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "Unauthorised" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const sent = (await db.emailEvent.findMany({ where: { type: "start-work" }, select: { userId: true } })).map((e) => e.userId);
  const users = await db.user.findMany({
    where: {
      email: { not: null },
      emailVerified: { not: null },
      suspendedAt: null,
      createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      projects: { none: {} },
      id: { notIn: sent },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: BATCH,
  });
  for (const user of users) await sendEmailOnce({ userId: user.id, type: "start-work" });
  return Response.json({ ok: true, considered: users.length }, { headers: { "cache-control": "no-store" } });
}
