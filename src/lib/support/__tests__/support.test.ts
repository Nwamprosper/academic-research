import { describe, expect, it } from "vitest";
import { parseTraceQuery } from "@/lib/admin/trace-query";
import { contextSummary, type ContextPack } from "../context";
import { firstReplyDue, isOverdue } from "../sla";

const rules = { supportSlaPaymentHours: 4, supportSlaOtherHours: 24 };
const created = new Date("2026-10-07T08:00:00Z");

describe("response targets", () => {
  it("gives payment tickets 4 hours and others 24", () => {
    expect(firstReplyDue({ category: "payments", createdAt: created }, rules).toISOString()).toBe("2026-10-07T12:00:00.000Z");
    expect(firstReplyDue({ category: "coins", createdAt: created }, rules).toISOString()).toBe("2026-10-08T08:00:00.000Z");
  });

  it("is overdue only without a reply, while open, past the target", () => {
    const later = new Date("2026-10-07T13:00:00Z");
    const base = { category: "payments", createdAt: created, firstResponseAt: null, status: "new" };
    expect(isOverdue(base, rules, later)).toBe(true);
    expect(isOverdue({ ...base, firstResponseAt: created }, rules, later)).toBe(false);
    expect(isOverdue({ ...base, status: "resolved" }, rules, later)).toBe(false);
    expect(isOverdue({ ...base, category: "other" }, rules, later)).toBe(false);
  });
});

describe("context pack summary", () => {
  const pack: ContextPack = {
    plan: "paid",
    coins: 1250,
    lastActions: [{ action: "chapter", reason: "spend", coins: -40, at: "" }],
    lastError: { task: "full-document", error: "Timed out", at: "" },
    groups: [{ code: "G7K2", status: "open", seatStatus: "paid", paidCount: 2, flagged: true }],
    orders: [{ id: "o1", kind: "package", status: "paid", amount: "NGN 5,000", at: "" }],
    devices: 2,
  };

  it("lists plan, coins, actions, error, groups and orders without any Seat ID", () => {
    const text = contextSummary(pack);
    expect(text).toContain("Plan: paid. Coins: 1,250. Devices: 2.");
    expect(text).toContain("chapter (-40)");
    expect(text).toContain("Last error: full-document: Timed out");
    expect(text).toContain("G7K2 open (held), seat paid, 2 paid");
    expect(text).toContain("package NGN 5,000 paid");
    expect(text).not.toMatch(/seat id/i);
  });

  it("says when there is no account", () => {
    expect(contextSummary(null)).toMatch(/visitor/);
  });
});

describe("parseTraceQuery", () => {
  it("reads the printed reference, a watermark ID, or a public code", () => {
    expect(parseTraceQuery("Ref k7q2mzp-AB3DEF7GHJ")).toEqual({ publicCode: "K7Q2MZP", watermarkId: "AB3DEF7GHJ" });
    expect(parseTraceQuery("AB3DEF7GHJ")).toEqual({ publicCode: "AB3DEF7GHJ", watermarkId: "AB3DEF7GHJ" });
    expect(parseTraceQuery("  ")).toEqual({ publicCode: null, watermarkId: null });
  });
});
