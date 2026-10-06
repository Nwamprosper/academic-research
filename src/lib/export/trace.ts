import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length: number): string {
  let code = "";
  for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** A fresh id for one export file (unique in `Export.watermarkId`; collisions are vanishingly rare). */
export function newWatermarkId(): string {
  return randomCode(10);
}

/** The short reference printed on exports: the owner's public code and the file's watermark id. */
export function traceText(publicCode: string, watermarkId: string): string {
  return `Ref ${publicCode}-${watermarkId}`;
}

/** The user's public code (never the email or id), created on first export. */
export async function ensurePublicCode(userId: string): Promise<string> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { publicCode: true } });
  if (user.publicCode) return user.publicCode;
  for (let i = 0; i < 6; i++) {
    try {
      const code = randomCode(7);
      const claimed = await db.user.updateMany({ where: { id: userId, publicCode: null }, data: { publicCode: code } });
      if (claimed.count) return code;
      const current = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { publicCode: true } });
      if (current.publicCode) return current.publicCode;
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002") throw error;
    }
  }
  throw new Error("Public code collision");
}
