import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type Client = Prisma.TransactionClient | typeof db;

export type ConfigKind = "package" | "pricing" | "cost" | "flag" | "site";

/** Writes one change into its config table. `after` holds the new values only. */
export async function writeConfigValue(client: Client, kind: ConfigKind, key: string, after: Record<string, unknown>): Promise<void> {
  if (kind === "package") {
    const data: Prisma.PackageConfigUpdateManyMutationInput = {};
    if (typeof after.priceMinor === "number") data.priceMinor = after.priceMinor;
    if (typeof after.coins === "number") data.coins = after.coins;
    if (typeof after.active === "boolean") data.active = after.active;
    await client.packageConfig.updateMany({ where: { id: key }, data });
  } else if (kind === "pricing") {
    const value = (after.value === null || after.value === undefined ? Prisma.JsonNull : after.value) as Prisma.InputJsonValue;
    await client.pricingConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
  } else if (kind === "cost") {
    const coins = Number(after.coins);
    await client.actionCost.upsert({ where: { action: key }, create: { action: key, coins }, update: { coins } });
  } else if (kind === "flag") {
    const enabled = Boolean(after.enabled);
    await client.featureFlag.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });
  } else if (kind === "site") {
    const value = (after.value ?? Prisma.JsonNull) as Prisma.InputJsonValue;
    await client.siteConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
}

let lastCheck = 0;
const CHECK_GAP_MS = 30_000;

/**
 * Applies scheduled changes whose effective time has passed (called by the config loader and the watch
 * job). Each change is claimed with a conditional update, so two servers never apply one twice.
 */
export async function applyDueConfigChanges(now = new Date(), force = false): Promise<number> {
  if (!force && Date.now() - lastCheck < CHECK_GAP_MS) return 0;
  lastCheck = Date.now();
  const due = await db.configChange.findMany({ where: { status: "scheduled", effectiveAt: { lte: now } }, orderBy: { effectiveAt: "asc" }, take: 50 });
  let applied = 0;
  for (const change of due) {
    const done = await db.$transaction(async (tx) => {
      const claimed = await tx.configChange.updateMany({ where: { id: change.id, status: "scheduled" }, data: { status: "applied", appliedAt: new Date() } });
      if (!claimed.count) return false;
      await writeConfigValue(tx, change.kind as ConfigKind, change.key, (change.after ?? {}) as Record<string, unknown>);
      return true;
    });
    if (done) applied++;
  }
  return applied;
}
