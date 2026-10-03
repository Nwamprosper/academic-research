import { isAuthorisedCron, runCleanup } from "@/lib/cleanup";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Daily clean-up (vercel.json cron). Vercel sends `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorisedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "Unauthorised" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const report = await runCleanup();
  return Response.json({ ok: true, report }, { headers: { "cache-control": "no-store" } });
}
