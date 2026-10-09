import { auth } from "@/auth";
import { CLIENT_EVENTS, type AnalyticsEventName } from "@/lib/analytics/events";
import { trackEvent } from "@/lib/analytics/track";
import { readUtm } from "@/lib/analytics/utm";
import { takeRateHit } from "@/lib/security/rate-limit";
import { requestIpHash } from "@/lib/security/request";

export const runtime = "nodejs";

/**
 * Browser-side product events (`name`, optional `props`, `path`, `utm`): only the client events in
 * CLIENT_EVENTS, rate-limited per account or network. Always answers 204 so a failure never shows.
 */
export async function POST(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.includes("application/json")) return new Response(null, { status: 415 });
  const body = (await request.json().catch(() => null)) as { name?: unknown; props?: unknown; path?: unknown; utm?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name : "";
  if (!(CLIENT_EVENTS as readonly string[]).includes(name)) return new Response(null, { status: 400 });

  const session = await auth();
  const userId = session?.user?.id ?? null;
  if (!(await takeRateHit("analytics", userId ?? (await requestIpHash())))) return new Response(null, { status: 204 });

  const utm = typeof body?.utm === "string" ? readUtm(new URLSearchParams(body.utm)) : undefined;
  await trackEvent(name as AnalyticsEventName, { userId, props: body?.props, path: typeof body?.path === "string" ? body.path : null, utm });
  return new Response(null, { status: 204 });
}
