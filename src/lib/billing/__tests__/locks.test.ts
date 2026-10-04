import { describe, expect, it } from "vitest";
import { PLAN_DEFAULTS } from "../defaults";
import {
  exportFormatState,
  exportState,
  freeDocumentPromptDue,
  isDocumentUsed,
  isPlanLocked,
  itReportState,
  lockedWorkTypes,
  opensUpgradeScreen,
  uploadState,
  versionHistoryState,
} from "../locks";
import { upgradePlanCards } from "../plan-features";
import type { ActionPrice, ReasonCode } from "../types";

const price = (reason: ReasonCode | null): ActionPrice => ({ coins: 10, blocked: reason ? { reason, message: "m" } : null });

describe("lock helpers for the Free plan", () => {
  it("shows the used free document as locked", () => {
    expect(isDocumentUsed(price("DOC_LOCKED"))).toBe(true);
    expect(isPlanLocked(price("DOC_LOCKED"))).toBe(true);
    expect(isDocumentUsed(price("OUT_OF_COINS"))).toBe(false);
    expect(isPlanLocked(price("OUT_OF_COINS"))).toBe(false);
    expect(isDocumentUsed(price(null))).toBe(false);
  });

  it("locks the IT report on Free and shows it as coming soon on paid plans", () => {
    expect(itReportState(price("NEED_UPGRADE"))).toBe("locked");
    expect(itReportState(undefined)).toBe("locked");
    expect(itReportState(price(null))).toBe("open");
    expect(itReportState(price("DAILY_LIMIT"))).toBe("open");
  });

  it("locks export and uploads by plan", () => {
    expect(exportState(PLAN_DEFAULTS.free)).toBe("open");
    expect(exportState(PLAN_DEFAULTS.student)).toBe("open");
    expect(exportState(PLAN_DEFAULTS.pro, "active")).toBe("open");
    expect(exportState(PLAN_DEFAULTS.student, "lapsed")).toBe("locked");
    expect(exportState({ canExport: false })).toBe("locked");
    expect(exportFormatState(PLAN_DEFAULTS.free, "pdf")).toBe("open");
    expect(exportFormatState(PLAN_DEFAULTS.free, "docx")).toBe("locked");
    expect(exportFormatState(PLAN_DEFAULTS.student, "docx")).toBe("open");
    expect(exportFormatState(PLAN_DEFAULTS.student, "citations")).toBe("locked");
    expect(exportFormatState(PLAN_DEFAULTS.pro, "citations")).toBe("open");
    expect(exportFormatState(PLAN_DEFAULTS.pro, "docx", "lapsed")).toBe("locked");
    expect(versionHistoryState(PLAN_DEFAULTS.student)).toBe("locked");
    expect(versionHistoryState(PLAN_DEFAULTS.pro)).toBe("open");
    expect(uploadState(PLAN_DEFAULTS.free)).toBe("open");
    expect(uploadState({ uploadKinds: [] })).toBe("locked");
    expect(uploadState(PLAN_DEFAULTS.pro)).toBe("open");
  });

  it("locks presentations and higher degrees on Free, higher degrees stay selectable on Student", () => {
    expect(lockedWorkTypes(PLAN_DEFAULTS.free)).toEqual(["presentation", "masters-dissertation", "phd-thesis"]);
    expect(lockedWorkTypes(PLAN_DEFAULTS.student)).toEqual([]);
    expect(lockedWorkTypes(PLAN_DEFAULTS.pro)).toEqual([]);
    expect(lockedWorkTypes({ documentKinds: ["lit-review"], dailyCap: null })).toEqual(["it-report", "presentation", "masters-dissertation", "phd-thesis"]);
  });

  it("opens the upgrade screen for empty coins and locked features, not for daily limits or email", () => {
    for (const reason of ["OUT_OF_COINS", "POOL_EMPTY", "DOC_LOCKED", "NEED_UPGRADE", "EXPORT_LOCKED"] as const) {
      expect(opensUpgradeScreen(reason, "free")).toBe(true);
    }
    expect(opensUpgradeScreen("POOL_EMPTY", "pro")).toBe(false);
    expect(opensUpgradeScreen("DAILY_LIMIT", "student")).toBe(false);
    expect(opensUpgradeScreen("EMAIL_UNVERIFIED", "free")).toBe(false);
    expect(opensUpgradeScreen(null)).toBe(false);
  });

  it("shows the post-document upgrade screen once, for the Free document only", () => {
    const base = { paid: false, promptShownAt: null, coinAction: "lit-review-short", status: "complete" };
    expect(freeDocumentPromptDue(base)).toBe(true);
    expect(freeDocumentPromptDue({ ...base, coinAction: "background", status: "flagged" })).toBe(true);
    expect(freeDocumentPromptDue({ ...base, promptShownAt: new Date() })).toBe(false);
    expect(freeDocumentPromptDue({ ...base, paid: true })).toBe(false);
    expect(freeDocumentPromptDue({ ...base, status: "streaming" })).toBe(false);
    expect(freeDocumentPromptDue({ ...base, coinAction: "qa" })).toBe(false);
  });

  it("builds Student and Pro cards side by side from config, with NGN prices", () => {
    const cards = upgradePlanCards(Object.values(PLAN_DEFAULTS));
    expect(cards.map((c) => c.id)).toEqual(["student", "pro"]);
    expect(cards[0].price).toBe("NGN 7,500");
    expect(cards[0].features).toContain("PDF export");
    expect(cards[1].lead).toBe("Everything in Student, plus:");
    expect(cards[1].features).not.toContain("PDF export");
    expect(cards[1].features).toContain("Citation export (BibTeX and RIS)");
  });
});
