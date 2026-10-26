/**
 * Brings existing libraries up to the source-record model (record fields, duplicate flags, chunk hashes).
 *   npx tsx --env-file-if-exists=.env scripts/backfill-sources.ts --dry-run   counts only, changes nothing
 *   npx tsx --env-file-if-exists=.env scripts/backfill-sources.ts             applies; safe to run again
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgConfig } from "../src/lib/pg-config";
import { backfillSources } from "../src/lib/rag/backfill";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new PrismaClient({ adapter: new PrismaPg(pgConfig(url)) });
  try {
    const dryRun = process.argv.includes("--dry-run");
    const counts = await backfillSources(client, { dryRun });
    console.info(`${dryRun ? "Dry run (nothing changed)" : "Applied"}:`);
    console.info(JSON.stringify(counts, null, 2));
  } finally {
    await client.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
