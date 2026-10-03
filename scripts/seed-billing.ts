/**
 * Seeds PlanConfig and ActionCost from src/lib/billing/defaults.ts.
 *   npm run db:seed-billing              inserts missing rows and upgrades rows still on a superseded default (keeps edited values)
 *   npm run db:seed-billing -- --reset   restores every row to the defaults
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seedBillingDefaults } from "../src/lib/billing/seed";
import { pgConfig } from "../src/lib/pg-config";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new PrismaClient({ adapter: new PrismaPg(pgConfig(url)) });
  try {
    const overwrite = process.argv.includes("--reset");
    const result = await seedBillingDefaults(client, { overwrite });
    console.info(`${overwrite ? "Restored" : "Inserted"} ${result.plans} plan rows and ${result.actions} action cost rows.`);
    if (result.updated) console.info(`Updated ${result.updated} rows (superseded default costs or newly added document kinds).`);
  } finally {
    await client.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
