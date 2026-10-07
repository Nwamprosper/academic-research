import "server-only";
import { headers } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { saltedHash } from "@/lib/security/hash";

type Client = Prisma.TransactionClient | typeof db;

export type AuditInput = {
  action: string;
  targetType?: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
};

function json(value: unknown) {
  if (value === undefined) return undefined;
  return value === null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue);
}

/** Appends one row to the audit log. Rows are never edited or deleted. */
export async function recordAudit(admin: { id: string; email?: string | null }, input: AuditInput, client: Client = db): Promise<void> {
  const h = await headers().catch(() => null);
  const ip = h?.get("x-forwarded-for")?.split(",")[0]?.trim();
  await client.adminAudit.create({
    data: {
      adminId: admin.id,
      adminEmail: admin.email ?? null,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      before: json(input.before),
      after: json(input.after),
      reason: input.reason?.trim() || null,
      ipHash: ip ? saltedHash(`ip:${ip}`) : null,
    },
  });
}
