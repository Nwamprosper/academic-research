import { describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { backfillSources } from "../backfill";

type Row = Record<string, unknown> & { id: string };

function fakeDb(papers: Row[], chunks: Row[]) {
  const table = (rows: Row[]) => ({
    findMany: async (args: { take: number; skip?: number; cursor?: { id: string } }) => {
      const start = args.cursor ? rows.findIndex((r) => r.id === args.cursor!.id) + (args.skip ?? 0) : 0;
      return rows.slice(start, start + args.take).map((r) => ({ ...r }));
    },
    update: async ({ where, data }: { where: { id: string }; data: Row }) => void Object.assign(rows.find((r) => r.id === where.id)!, data),
    delete: async ({ where }: { where: { id: string } }) => void rows.splice(rows.findIndex((r) => r.id === where.id), 1),
  });
  return { paper: table(papers), chunk: table(chunks) } as unknown as PrismaClient;
}

const paper = (id: string, over: Record<string, unknown> = {}): Row => ({
  title: "Phonics instruction and early reading in Lagos primary schools",
  authors: [{ name: "Chidi Odibo" }],
  year: 2023,
  venue: "Journal of Early Literacy",
  doi: null,
  landingUrl: null,
  normTitle: null,
  corporateAuthor: false,
  missingFields: [],
  possibleDuplicateOfId: null,
  ...over,
  id,
});

describe("backfillSources", () => {
  const make = () =>
    fakeDb(
      [paper("a"), paper("b", { venue: "OSF Preprints" }), paper("c", { title: "Soil erosion", authors: [] })],
      [
        { id: "k1", documentId: "d1", text: "Same passage here.", textHash: null },
        { id: "k2", documentId: "d1", text: "same passage HERE", textHash: null },
        { id: "k3", documentId: "d2", text: "Same passage here.", textHash: null },
      ],
    );

  it("counts without changing anything on a dry run", async () => {
    const db = make();
    const counts = await backfillSources(db, { dryRun: true });
    expect(counts).toMatchObject({ records: 3, merged: 1, incomplete: 1, chunksDropped: 1, chunksHashed: 2 });
    expect((await db.paper.findMany({ take: 10 })).every((p) => p.normTitle === null)).toBe(true);
    expect(await db.chunk.findMany({ take: 10 })).toHaveLength(3);
  });

  it("is idempotent when applied", async () => {
    const db = make();
    await backfillSources(db, { dryRun: false });
    expect(await db.chunk.findMany({ take: 10 })).toHaveLength(2);
    const again = await backfillSources(db, { dryRun: false });
    expect(again).toMatchObject({ chunksHashed: 0, chunksDropped: 0 });
  });
});
