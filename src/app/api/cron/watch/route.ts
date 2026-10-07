import { runAlertChecks } from "@/lib/admin/alerts";
import { applyDueConfigChanges } from "@/lib/billing/config-changes";
import { isAuthorisedCron } from "@/lib/cleanup";
import { expireGroups } from "@/lib/groups/service";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * The 10-minute watch (GitHub Actions schedule, `.github/workflows/watch.yml`): applies scheduled price
 * changes, closes groups whose window ended, re-delivers paid orders once, and raises alerts.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorisedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "Unauthorised" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const now = new Date();
  const [configChanges, groups] = await Promise.all([applyDueConfigChanges(now, true).catch(() => -1), expireGroups(now).catch(() => -1)]);
  const alerts = await runAlertChecks();
  return Response.json({ ok: true, configChanges, groups, alerts }, { headers: { "cache-control": "no-store" } });
}
