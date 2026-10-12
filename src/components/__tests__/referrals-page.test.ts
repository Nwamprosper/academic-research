import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ withdrawalsFail: false, available: 0, summaryFail: false }));

vi.mock("@/lib/actions/withdrawals", () => ({ requestWithdrawalAction: async () => ({}) }));
vi.mock("@/lib/session", () => ({ requireUser: async () => ({ id: "u1" }) }));
vi.mock("@/lib/billing/config", () => ({ getPricing: async () => ({ referralPct: 15, refundWindowDays: 7, payoutMinimumKobo: 500_000 }) }));
vi.mock("@/lib/referrals/service", () => ({
  referralSummary: async () => ({ code: "ABC123", balanceKobo: state.available, pendingKobo: 0, creditedKobo: state.available, signedUp: 0, paid: 0, credits: [] }),
}));
vi.mock("@/lib/withdrawals/service", () => ({
  withdrawableKobo: async () => {
    if (state.withdrawalsFail) throw new Error("TableDoesNotExist");
    return state.available;
  },
  listUserWithdrawals: async () => [],
}));

import WalletPage from "@/app/(app)/account/wallet/page";
import { WithdrawPanel } from "../withdraw-panel";

const BAD = "Something went wrong";

describe("referrals page (Save and earn)", () => {
  beforeEach(() => {
    state.withdrawalsFail = false;
    state.available = 0;
  });

  it.each([
    ["a user with no wallet", 0],
    ["a user with a wallet", 900_000],
  ])("renders for %s without an error", async (_name, available) => {
    state.available = available;
    const page = await WalletPage();
    expect(page).toBeTruthy();
    const panel = renderToStaticMarkup(await WithdrawPanel({ userId: "u1", minimumKobo: 500_000 }));
    expect(panel).not.toContain(BAD);
    expect(panel).toContain("Withdraw earnings");
  });

  it("keeps the page up and shows only the withdrawal section as unavailable when its data fails", async () => {
    state.withdrawalsFail = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const page = await WalletPage();
    expect(page).toBeTruthy();
    const panel = renderToStaticMarkup(await WithdrawPanel({ userId: "u1", minimumKobo: 500_000 }));
    expect(panel).toContain("unavailable");
    expect(panel).toContain("Try again");
    expect(panel).not.toContain(BAD);
  });
});
