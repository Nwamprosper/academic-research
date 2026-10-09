import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { audienceTags } from "@/lib/feedback/audience";
import type { ArrivalUtm } from "./utm";
import { ANALYTICS_RETENTION_MONTHS, cleanPath, cleanProps, isAnalyticsEvent } from "./events";

export type TrackInput = { userId?: string | null; props?: unknown; path?: string | null; utm?: Partial<ArrivalUtm> };

/**
 * Records one product event with the account's internal plan and region tags. Signed-out events carry no
 * identifier. Never throws: analytics must not break the action it describes.
 */
export async function trackEvent(name: string, input: TrackInput = {}): Promise<boolean> {
  if (!isAnalyticsEvent(name)) return false;
  try {
    const tags = input.userId ? await audienceTags(input.userId) : null;
    const props = cleanProps(input.props);
    await db.analyticsEvent.create({
      data: {
        name,
        userId: tags ? input.userId : null,
        plan: tags?.plan ?? null,
        region: tags?.region ?? null,
        props: (props ?? undefined) as Prisma.InputJsonValue | undefined,
        path: cleanPath(input.path),
        utmSource: input.utm?.utmSource ?? null,
        utmMedium: input.utm?.utmMedium ?? null,
        utmCampaign: input.utm?.utmCampaign ?? null,
      },
    });
    return true;
  } catch (error) {
    console.error(JSON.stringify({ event: "analytics.track_failed", name, error: error instanceof Error ? error.name : "UnknownError" }));
    return false;
  }
}

/** Nightly cleanup: deletes events older than the retention period. */
export async function deleteOldAnalyticsEvents(now = new Date()): Promise<{ deleted: number }> {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - ANALYTICS_RETENTION_MONTHS);
  const { count } = await db.analyticsEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return { deleted: count };
}
