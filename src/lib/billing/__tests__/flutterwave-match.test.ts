import { describe, expect, it } from "vitest";
import { matchRenewal } from "../flutterwave/match";

const student = { id: "sub-student", packageId: "intl_student", processorPlanId: "111" };
const pro = { id: "sub-pro", packageId: "intl_pro", processorPlanId: null };

describe("matchRenewal", () => {
  it("matches the plan stored on the subscription", () => {
    expect(matchRenewal([pro, student], "111", [])).toEqual({ subscriptionId: "sub-student", exact: true });
  });

  it("matches an unlinked subscription by its package's configured plan", () => {
    expect(matchRenewal([student, pro], "222", ["intl_pro"])).toEqual({ subscriptionId: "sub-pro", exact: true });
  });

  it("does not match a linked subscription by package when its stored plan differs", () => {
    expect(matchRenewal([{ ...student, processorPlanId: "999" }, pro], "111", ["intl_student"])).toBeNull();
  });

  it("falls back to the only subscription for the email, marked inexact", () => {
    expect(matchRenewal([student], "333", [])).toEqual({ subscriptionId: "sub-student", exact: false });
  });

  it("returns nothing with no candidates or several unmatched ones", () => {
    expect(matchRenewal([], "111", [])).toBeNull();
    expect(matchRenewal([student, { ...pro, processorPlanId: "444" }], "333", [])).toBeNull();
  });
});
