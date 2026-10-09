import "server-only";
import { db } from "@/lib/db";

/** Quiet mode: true when the account has turned off all rating and share prompts. */
export async function promptsOff(userId: string): Promise<boolean> {
  const row = await db.promptState.findUnique({ where: { userId }, select: { promptsOff: true } }).catch(() => null);
  return row?.promptsOff ?? false;
}

export async function setQuietMode(userId: string, on: boolean): Promise<void> {
  await db.promptState.upsert({ where: { userId }, create: { userId, promptsOff: on }, update: { promptsOff: on } });
}
