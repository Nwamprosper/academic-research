import "server-only";
import { db } from "@/lib/db";

export type ActiveBanner = { id: string; message: string; tone: string };

const CACHE_MS = 60_000;
let cache: { banner: ActiveBanner | null; at: number } | null = null;

/** The known-issues banner shown to everyone while active (cached for a minute). */
export async function getActiveBanner(): Promise<ActiveBanner | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.banner;
  let banner: ActiveBanner | null = null;
  try {
    const now = new Date();
    const row = await db.siteBanner.findFirst({
      where: { active: true, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      orderBy: { startsAt: "desc" },
      select: { id: true, message: true, tone: true },
    });
    banner = row;
  } catch {
    banner = null;
  }
  cache = { banner, at: Date.now() };
  return banner;
}

export function clearBannerCache() {
  cache = null;
}
