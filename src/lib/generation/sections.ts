import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** What a finished section keeps so the output can be rebuilt without writing it again. */
export type SectionCitations = {
  rows: { marker: string; paperId: string | null; chunkId: string | null; page: number | null; valid: boolean }[];
  /** How the source was read: full text, abstract, upload, or none. */
  source: string;
  cached: boolean;
  workType?: string;
  fileVersion?: string;
  /** Uploaded file ids the section cites. */
  citedFileIds: string[];
};

export type DoneSection = {
  index: number;
  sourceKey: string;
  title: string;
  content: string;
  rawContent: string;
  citations: SectionCitations;
  validation: unknown;
};

/** Finished sections of a job, by index. */
export async function loadDoneSections(generationId: string): Promise<Map<number, DoneSection>> {
  const rows = await db.generationSection.findMany({ where: { generationId, status: "done" }, orderBy: { index: "asc" } });
  return new Map(
    rows.map((r) => [
      r.index,
      {
        index: r.index,
        sourceKey: r.sourceKey,
        title: r.title,
        content: r.content ?? "",
        rawContent: r.rawContent ?? "",
        citations: r.citations as SectionCitations,
        validation: r.validation,
      },
    ]),
  );
}

/** Indexes (0..total-1) still to write: every one that is not already done. Done sections are never written again. */
export function pendingIndexes(total: number, done: ReadonlySet<number>): number[] {
  return Array.from({ length: total }, (_, i) => i).filter((i) => !done.has(i));
}

/** Saves a section the moment it completes, and counts the attempt. */
export async function saveDoneSection(generationId: string, section: Omit<DoneSection, "validation"> & { validation: unknown }): Promise<void> {
  const data = {
    sourceKey: section.sourceKey,
    title: section.title,
    status: "done",
    content: section.content,
    rawContent: section.rawContent,
    citations: section.citations as unknown as Prisma.InputJsonValue,
    validation: section.validation as Prisma.InputJsonValue,
  };
  await db.generationSection.upsert({
    where: { generationId_index: { generationId, index: section.index } },
    create: { generationId, index: section.index, attempts: 1, ...data },
    update: { ...data, attempts: { increment: 1 } },
  });
}

/** Records that a section failed, keeping the sections already done. */
export async function markSectionFailed(generationId: string, index: number, sourceKey: string, title: string): Promise<void> {
  await db.generationSection.upsert({
    where: { generationId_index: { generationId, index } },
    create: { generationId, index, sourceKey, title, status: "failed", attempts: 1 },
    update: { status: "failed", attempts: { increment: 1 } },
  });
}

/** Marks the job alive: staleness is measured from this. */
export async function heartbeat(generationId: string): Promise<void> {
  await db.generation.update({ where: { id: generationId }, data: { lastHeartbeat: new Date() } }).catch(() => undefined);
}
