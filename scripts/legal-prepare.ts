/**
 * Saves version 1.1 of the Terms and the Privacy Policy (src/lib/legal/v1-1.ts) as unpublished versions,
 * for review and publishing at /admin/content. Material changes, dated at the earliest allowed effective date
 * (14 days' notice); the date can be changed at /admin/content before publishing. Re-running updates the
 * unpublished versions; published versions are never touched.
 *   npm run legal:prepare
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { earliestEffective } from "../src/lib/legal/schedule";
import { LEGAL_V1_1, missingBusinessDetails } from "../src/lib/legal/v1-1";
import { pgConfig } from "../src/lib/pg-config";

async function main() {
  const missing = missingBusinessDetails();
  if (missing.length) throw new Error(`Fill in the business details in src/lib/legal/v1-1.ts first: ${missing.join(", ")}`);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new PrismaClient({ adapter: new PrismaPg(pgConfig(url)) });
  try {
    const effectiveAt = earliestEffective(new Date());
    for (const [type, doc] of Object.entries(LEGAL_V1_1)) {
      const existing = await client.legalDocument.findUnique({ where: { type_version: { type, version: doc.version } }, select: { id: true, status: true } });
      const data = { summary: doc.summary, body: doc.body, changeLog: doc.changeLog, material: true, effectiveAt };
      if (!existing) {
        await client.legalDocument.create({ data: { type, version: doc.version, status: "draft", ...data } });
        console.info(`${type} ${doc.version}: saved as unpublished, effective ${effectiveAt.toISOString().slice(0, 10)}.`);
      } else if (existing.status === "draft") {
        await client.legalDocument.update({ where: { id: existing.id }, data });
        console.info(`${type} ${doc.version}: unpublished version updated.`);
      } else {
        console.info(`${type} ${doc.version}: already ${existing.status}; left unchanged.`);
      }
    }
  } finally {
    await client.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
