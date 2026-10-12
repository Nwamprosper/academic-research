"use server";

import { revalidatePath } from "next/cache";
import { requestSeatRefund } from "@/lib/billing/refunds";
import { BILLING_COPY } from "@/lib/copy/billing";
import { isEnabled } from "@/lib/flags";
import { activateSeat, createGroup, joinGroup } from "@/lib/groups/service";
import { sendPhoneCode, verifyPhoneCode } from "@/lib/phone/service";
import { requestContext } from "@/lib/security/request";
import { requireUser } from "@/lib/session";

const G = BILLING_COPY.groups;
const P = BILLING_COPY.phone;

export type GroupActionResult = { ok: true; code?: string; seatRowId?: string; coins?: number; message?: string } | { ok: false; message: string };

export async function createGroupAction(packageId: string): Promise<GroupActionResult> {
  const user = await requireUser();
  if (!(await isEnabled("groupPool"))) return { ok: false, message: G.errors.PAUSED };
  const result = await createGroup(user.id, String(packageId), await requestContext());
  if (!result.ok) return { ok: false, message: G.errors[result.error] };
  revalidatePath("/account/groups");
  return { ok: true, code: result.code, seatRowId: result.seatRowId };
}

export async function joinGroupAction(code: string): Promise<GroupActionResult> {
  const user = await requireUser();
  if (!(await isEnabled("groupPool"))) return { ok: false, message: G.errors.PAUSED };
  const result = await joinGroup(user.id, String(code), await requestContext());
  if (!result.ok) return { ok: false, message: G.errors[result.error] };
  return { ok: true, code: String(code).toUpperCase(), seatRowId: result.seatRowId };
}

export async function activateSeatAction(seatId: string): Promise<GroupActionResult> {
  const user = await requireUser();
  const result = await activateSeat(user.id, String(seatId));
  if (!result.ok) return { ok: false, message: G.errors[result.error] };
  revalidatePath("/", "layout");
  return { ok: true, coins: result.coins, message: G.activated(result.coins.toLocaleString("en-GB")) };
}

export async function requestSeatRefundAction(seatRowId: string): Promise<GroupActionResult> {
  const user = await requireUser();
  const result = await requestSeatRefund(user.id, String(seatRowId));
  if (!result.ok) return { ok: false, message: G.errors[result.error] };
  revalidatePath("/account/groups");
  return { ok: true, message: G.refunded };
}

export async function sendPhoneCodeAction(phone: string): Promise<{ ok: true; devCode?: string } | { ok: false; message: string }> {
  const user = await requireUser();
  const result = await sendPhoneCode(user.id, String(phone));
  if (!result.ok) return { ok: false, message: P.errors[result.error] };
  return result;
}

export async function verifyPhoneCodeAction(code: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const result = await verifyPhoneCode(user.id, String(code));
  if (!result.ok) return { ok: false, message: P.errors[result.error] };
  revalidatePath("/account/groups");
  return { ok: true, message: P.verified };
}
