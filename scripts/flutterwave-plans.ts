/**
 * Creates the Flutterwave monthly payment plans for the international plans that do not have one yet and
 * stores their ids in PackageConfig.processorPlanId. Safe to run again: plans already linked are skipped.
 *
 *   npm run flutterwave:plans
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgConfig } from "../src/lib/pg-config";

const BASE = "https://api.flutterwave.com/v3";

async function main() {
  const key = process.env.FLUTTERWAVE_SECRET_KEY?.trim();
  if (!key) throw new Error("FLUTTERWAVE_SECRET_KEY is not set");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const db = new PrismaClient({ adapter: new PrismaPg(pgConfig(process.env.DATABASE_URL)) });
  try {
    const plans = await db.packageConfig.findMany({ where: { kind: "subscription", active: true } });
    for (const plan of plans) {
      if (plan.processorPlanId) {
        console.log(`${plan.id}: already linked`);
        continue;
      }
      const response = await fetch(`${BASE}/payment-plans`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ name: `Academic Research ${plan.id}`, amount: plan.priceMinor / 100, currency: plan.currency, interval: "monthly" }),
      });
      const json = (await response.json()) as { status?: string; message?: string; data?: { id: number } };
      if (json.status !== "success" || !json.data) throw new Error(`${plan.id}: ${json.message ?? response.status}`);
      await db.packageConfig.update({ where: { id: plan.id }, data: { processorPlanId: String(json.data.id) } });
      console.log(`${plan.id}: created plan ${json.data.id}`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
