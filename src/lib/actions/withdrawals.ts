"use server";

import { revalidatePath } from "next/cache";
import { getPricing } from "@/lib/billing/config";
import { formatMoney } from "@/lib/billing/format";
import { WITHDRAW_COPY } from "@/lib/copy/withdrawals";
import { takeRateHit } from "@/lib/security/rate-limit";
import { getCurrentUser } from "@/lib/session";
import { parseNairaToKobo, requestWithdrawal } from "@/lib/withdrawals/service";
import type { FormState } from "./state";

const E = WITHDRAW_COPY.errors;

function field(form: FormData, name: string, max = 120): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** The Withdraw form on the wallet page. The account number is read, validated and stored; it is never logged or returned. */
export async function requestWithdrawalAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: E.AUTH as string };
  if (!(await takeRateHit("withdrawal", user.id))) return { error: E.RATE as string };
  const amountKobo = parseNairaToKobo(field(form, "amount", 20));
  if (amountKobo === null) return { error: E.AMOUNT as string };

  const result = await requestWithdrawal(user.id, {
    amountKobo,
    bankName: field(form, "bank"),
    accountNumber: field(form, "accountNumber", 20).replace(/\s/g, ""),
    accountName: field(form, "accountName", 100),
    idempotencyKey: field(form, "key", 64),
  });
  if (!result.ok) {
    const message = E[result.error];
    if (typeof message === "function") {
      const { payoutMinimumKobo } = await getPricing();
      return { error: message(formatMoney(payoutMinimumKobo, "NGN")) };
    }
    return { error: message ?? (E.FAILED as string) };
  }
  revalidatePath("/account/wallet");
  return { message: WITHDRAW_COPY.sent };
}
