import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
  const tx = { legalDocument: { updateMany: vi.fn(), update: vi.fn() } };
  return {
    tx,
    db: {
      legalDocument: { findMany: vi.fn() },
      user: { findMany: vi.fn() },
      legalNotice: { createMany: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
    emailConfigured: vi.fn(() => true),
    sendPlainEmailBatch: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/email", () => ({ emailConfigured: mocks.emailConfigured, sendPlainEmailBatch: mocks.sendPlainEmailBatch }));

import { activateScheduledLegal, sendLegalNotices } from "../notice";
import { earliestEffective, NOTICE_DAYS, publishOutcome } from "../schedule";

const NOW = new Date("2026-10-09T10:00:00Z");
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

const terms = { id: "t11", type: "terms", version: "1.1", summary: "Plain summary.", changeLog: "1.1: refund rule and company details.", effectiveAt: day("2026-10-24") };
const privacy = { id: "p11", type: "privacy", version: "1.1", summary: "Privacy summary.", changeLog: "", effectiveAt: day("2026-10-24") };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.emailConfigured.mockReturnValue(true);
  mocks.sendPlainEmailBatch.mockResolvedValue(undefined);
});

describe("publishOutcome", () => {
  it("needs 14 full days' notice for a material change to a live document", () => {
    expect(NOTICE_DAYS).toBe(14);
    expect(earliestEffective(NOW)).toEqual(day("2026-10-24"));
    expect(publishOutcome({ material: true, effectiveAt: day("2026-10-23") }, true, NOW)).toEqual({ ok: false, error: "NOTICE", earliest: day("2026-10-24") });
    expect(publishOutcome({ material: true, effectiveAt: day("2026-10-24") }, true, NOW)).toEqual({ ok: true, status: "scheduled" });
  });

  it("lets minor changes and first versions go live now, and schedules anything dated later", () => {
    expect(publishOutcome({ material: false, effectiveAt: day("2026-10-09") }, true, NOW)).toEqual({ ok: true, status: "active" });
    expect(publishOutcome({ material: true, effectiveAt: day("2026-10-01") }, false, NOW)).toEqual({ ok: true, status: "active" });
    expect(publishOutcome({ material: false, effectiveAt: day("2026-10-12") }, true, NOW)).toEqual({ ok: true, status: "scheduled" });
  });

  it("treats midnight exactly 14 days on as enough notice", () => {
    expect(earliestEffective(day("2026-10-09"))).toEqual(day("2026-10-23"));
  });
});

describe("sendLegalNotices", () => {
  it("emails each user once, listing every changed document, and records the notices", async () => {
    mocks.db.legalDocument.findMany.mockResolvedValueOnce([terms, privacy]);
    mocks.db.user.findMany
      .mockResolvedValueOnce([
        { id: "u1", email: "ada@example.com", name: "Ada", legalNotices: [] },
        { id: "u2", email: "ben@example.com", name: "Ben", legalNotices: [{ documentId: "p11" }] },
      ])
      .mockResolvedValueOnce([]);

    expect(await sendLegalNotices(NOW)).toEqual({ sent: 2, failed: 0, skipped: 0 });
    const [messages] = mocks.sendPlainEmailBatch.mock.calls[0];
    expect(messages[0].to).toBe("ada@example.com");
    expect(messages[0].subject).toBe("Changes to the Libresci Terms and Conditions and Privacy Policy");
    expect(messages[0].text).toContain("take effect on 24 October 2026");
    expect(messages[0].text).toContain("1.1: refund rule and company details.");
    expect(messages[0].text).toContain("/terms#upcoming");
    expect(messages[0].text).toContain("/privacy#upcoming");
    expect(messages[1].subject).toBe("Changes to the Libresci Terms and Conditions");
    expect(mocks.db.legalNotice.createMany).toHaveBeenCalledWith({
      data: [
        { documentId: "t11", userId: "u1", sentAt: NOW },
        { documentId: "p11", userId: "u1", sentAt: NOW },
        { documentId: "t11", userId: "u2", sentAt: NOW },
      ],
      skipDuplicates: true,
    });
  });

  it("only considers scheduled material versions that have not taken effect", async () => {
    mocks.db.legalDocument.findMany.mockResolvedValueOnce([]);
    expect(await sendLegalNotices(NOW)).toEqual({ sent: 0, failed: 0, skipped: 0 });
    expect(mocks.db.legalDocument.findMany.mock.calls[0][0].where).toEqual({ status: "scheduled", material: true, effectiveAt: { gt: NOW } });
    expect(mocks.db.user.findMany).not.toHaveBeenCalled();
  });

  it("records nothing when sending fails, so the next run tries again", async () => {
    mocks.db.legalDocument.findMany.mockResolvedValueOnce([terms]);
    mocks.db.user.findMany.mockResolvedValueOnce([{ id: "u1", email: "ada@example.com", name: "Ada", legalNotices: [] }]);
    mocks.sendPlainEmailBatch.mockRejectedValueOnce(new Error("rate limited"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendLegalNotices(NOW)).toEqual({ sent: 0, failed: 1, skipped: 0 });
    expect(mocks.db.legalNotice.createMany).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("waits without recording when email is not set up", async () => {
    mocks.emailConfigured.mockReturnValue(false);
    mocks.db.legalDocument.findMany.mockResolvedValueOnce([terms]);
    mocks.db.user.findMany.mockResolvedValueOnce([{ id: "u1", email: "ada@example.com", name: "Ada", legalNotices: [] }]);
    expect(await sendLegalNotices(NOW)).toEqual({ sent: 0, failed: 0, skipped: 1 });
    expect(mocks.sendPlainEmailBatch).not.toHaveBeenCalled();
  });
});

describe("activateScheduledLegal", () => {
  it("makes the latest due version live and retires the one it replaces", async () => {
    mocks.db.legalDocument.findMany.mockResolvedValueOnce([
      { id: "t12", type: "terms", version: "1.2", effectiveAt: day("2026-10-08") },
      { id: "t11", type: "terms", version: "1.1", effectiveAt: day("2026-10-01") },
    ]);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await activateScheduledLegal(NOW)).toEqual({ activated: 1 });
    expect(mocks.tx.legalDocument.updateMany).toHaveBeenCalledWith({ where: { type: "terms", status: "active" }, data: { status: "retired" } });
    expect(mocks.tx.legalDocument.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["t11"] } }, data: { status: "retired" } });
    expect(mocks.tx.legalDocument.update).toHaveBeenCalledWith({ where: { id: "t12" }, data: { status: "active" } });
    info.mockRestore();
  });
});
