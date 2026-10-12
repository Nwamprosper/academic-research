import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { UserWithdrawal } from "@/lib/withdrawals/service";

vi.mock("@/lib/actions/withdrawals", () => ({ requestWithdrawalAction: async () => ({}) }));

import { WithdrawSection } from "../withdraw-section";

const item = (over: Partial<UserWithdrawal>): UserWithdrawal => ({
  id: "w1",
  amountKobo: 500_000,
  status: "pending",
  bankName: "Access Bank",
  accountLast4: "6789",
  requestedAt: "2026-10-01T10:00:00.000Z",
  paidAt: null,
  payoutReference: null,
  rejectReason: null,
  ...over,
});

const render = (props: Partial<Parameters<typeof WithdrawSection>[0]> = {}) =>
  renderToStaticMarkup(createElement(WithdrawSection, { availableKobo: 1_200_000, minimumKobo: 500_000, hasOpenRequest: false, withdrawals: [], ...props }));

const buttonTag = (html: string) => html.match(/<button[^>]*>Withdraw<\/button>/)?.[0] ?? "";

describe("WithdrawSection", () => {
  it("enables Withdraw when the balance reaches the minimum", () => {
    const tag = buttonTag(render());
    expect(tag).not.toBe("");
    expect(tag).not.toMatch(/ disabled=/);
  });

  it("disables Withdraw and states the minimum when the balance is below it", () => {
    const html = render({ availableKobo: 400_000 });
    expect(buttonTag(html)).toMatch(/ disabled=/);
    expect(html).toMatch(/Minimum withdrawal[^<]*5,000/);
  });

  it("blocks a second request while one is open and explains why", () => {
    const html = render({ hasOpenRequest: true, withdrawals: [item({ status: "approved" })] });
    expect(buttonTag(html)).toMatch(/ disabled=/);
    expect(html).toContain("withdrawal in progress");
    expect(html).toContain("Approved");
  });

  it("shows Paid with date and reference, Rejected with the reason, and an empty history message", () => {
    const html = render({
      withdrawals: [
        item({ id: "w2", status: "paid", paidAt: "2026-10-03T09:00:00.000Z", payoutReference: "TRF-77" }),
        item({ id: "w3", status: "rejected", rejectReason: "Account name does not match" }),
      ],
    });
    expect(html).toMatch(/Paid on[^<]*TRF-77/);
    expect(html).toContain("Account name does not match");
    expect(html).toContain("back in your wallet");
    expect(render()).toContain("No withdrawals yet.");
  });

  it("shows only masked account numbers", () => {
    const html = render({ withdrawals: [item({})] });
    expect(html).toContain("******6789");
    expect(html).not.toMatch(/\d{10}/);
  });
});
