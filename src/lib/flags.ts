import "server-only";
import { db } from "@/lib/db";

/** Features the owner can switch on or off from the admin area without a redeploy. */
export const FLAG_DEFAULTS = {
  groupPool: true,
  topups: true,
  freeTier: true,
  supportDesk: true,
  chatAssistant: true,
  newTemplates: false,
  integrityReminder: false,
} as const;

export type FlagKey = keyof typeof FLAG_DEFAULTS;

export const FLAG_KEYS = Object.keys(FLAG_DEFAULTS) as FlagKey[];

const CACHE_MS = 60_000;
let cache: { values: Record<FlagKey, boolean>; at: number } | null = null;

export async function getFlags(): Promise<Record<FlagKey, boolean>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.values;
  const values = { ...FLAG_DEFAULTS } as Record<FlagKey, boolean>;
  try {
    const rows = await db.featureFlag.findMany();
    for (const row of rows) if (row.key in FLAG_DEFAULTS) values[row.key as FlagKey] = row.enabled;
  } catch (error) {
    console.error(JSON.stringify({ event: "flags.load_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  }
  cache = { values, at: Date.now() };
  return values;
}

export async function isEnabled(key: FlagKey): Promise<boolean> {
  return (await getFlags())[key];
}

export function clearFlagCache() {
  cache = null;
}
