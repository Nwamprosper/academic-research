import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getPlanConfig } from "@/lib/billing/config";
import { VERSION_LIMIT } from "@/lib/billing/defaults";
import { VERSIONS_COPY } from "@/lib/copy/versions";
import { db } from "@/lib/db";
import { FULL_DOCUMENT_TASK, HIDDEN_TASKS } from "@/lib/generation/types";

/** Versions kept per output (Pro); older ones are deleted as new ones arrive. */
export { VERSION_LIMIT };

export type VersionReason = "rewrite" | "restore" | "correction";

export function versionReason(value: string): VersionReason {
  return value === "restore" || value === "correction" ? value : "rewrite";
}

export type VersionSnapshot = {
  userId: string;
  generationId: string;
  content: string;
  rawContent: string | null;
  references: unknown;
  reason: VersionReason;
  section?: string | null;
};

export type VersionItem = { id: string; reason: VersionReason; section: string | null; createdAt: Date; words: number };

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Whether the user's plan keeps versions (Pro). */
export async function keepsVersions(userId: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true, planStatus: true } });
  if (!user || user.planStatus === "lapsed") return false;
  return (await getPlanConfig(user.plan)).versionHistory;
}

/** Stores the output as it was before a change, then keeps only the newest `VERSION_LIMIT`. */
export async function snapshotOutput(tx: Prisma.TransactionClient, snapshot: VersionSnapshot): Promise<void> {
  await tx.outputVersion.create({
    data: {
      userId: snapshot.userId,
      generationId: snapshot.generationId,
      content: snapshot.content,
      rawContent: snapshot.rawContent,
      references: (snapshot.references ?? undefined) as Prisma.InputJsonValue | undefined,
      reason: snapshot.reason,
      section: snapshot.section ?? null,
    },
  });
  const stale = await tx.outputVersion.findMany({
    where: { generationId: snapshot.generationId },
    orderBy: { createdAt: "desc" },
    skip: VERSION_LIMIT,
    select: { id: true },
  });
  if (stale.length) await tx.outputVersion.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
}

/** An output's kept versions, newest first. */
export async function listVersions(userId: string, generationId: string): Promise<VersionItem[]> {
  const rows = await db.outputVersion.findMany({
    where: { userId, generationId },
    orderBy: { createdAt: "desc" },
    take: VERSION_LIMIT,
    select: { id: true, reason: true, section: true, createdAt: true, content: true },
  });
  return rows.map((r) => ({ id: r.id, reason: versionReason(r.reason), section: r.section, createdAt: r.createdAt, words: words(r.content) }));
}

/** One kept version of the user's output, or null. */
export async function getVersion(userId: string, generationId: string, versionId: string) {
  return db.outputVersion.findFirst({
    where: { id: versionId, userId, generationId },
    select: { id: true, content: true, reason: true, section: true, createdAt: true, references: true },
  });
}

export type RestoreResult = { ok: true } | { ok: false; message: string; upgrade?: boolean };

/**
 * Puts a kept version back as the output's text (Pro). The text it replaces is kept as a version first,
 * so a restore can itself be undone.
 */
export async function restoreVersion(userId: string, generationId: string, versionId: string): Promise<RestoreResult> {
  if (!(await keepsVersions(userId))) return { ok: false, message: VERSIONS_COPY.locked, upgrade: true };
  const output = await db.generation.findFirst({
    where: { id: generationId, userId, OR: [{ task: { notIn: HIDDEN_TASKS } }, { task: FULL_DOCUMENT_TASK }] },
    select: { id: true, status: true, content: true, rawContent: true, references: true, updatedAt: true },
  });
  if (!output?.content || (output.status !== "complete" && output.status !== "flagged")) return { ok: false, message: VERSIONS_COPY.notFound };
  const version = await db.outputVersion.findFirst({ where: { id: versionId, userId, generationId }, select: { content: true, rawContent: true, references: true } });
  if (!version) return { ok: false, message: VERSIONS_COPY.notFound };

  const done = await db.$transaction(async (tx) => {
    const updated = await tx.generation.updateMany({
      where: { id: generationId, updatedAt: output.updatedAt },
      data: {
        content: version.content,
        rawContent: version.rawContent ?? output.rawContent,
        ...(version.references ? { references: version.references as Prisma.InputJsonValue } : {}),
      },
    });
    if (updated.count !== 1) return false;
    await snapshotOutput(tx, { userId, generationId, content: output.content!, rawContent: output.rawContent, references: output.references, reason: "restore" });
    return true;
  });
  return done ? { ok: true } : { ok: false, message: VERSIONS_COPY.busy };
}
