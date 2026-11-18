import { describe, expect, it } from "vitest";
import { PACKAGE_DEFAULTS, PLAN_DEFAULTS } from "../defaults";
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
const { free, paid } = PLAN_DEFAULTS;

describe("lock helpers", () => {
  it("shows the used free document as locked", () => {
    expect(isDocumentUsed(price("DOC_LOCKED"))).toBe(true);
    expect(isPlanLocked(price("DOC_LOCKED"))).toBe(true);
    expect(isDocumentUsed(price("OUT_OF_COINS"))).toBe(false);
    expect(isPlanLocked(price("OUT_OF_COINS"))).toBe(false);
    expect(isDocumentUsed(price(null))).toBe(false);
  });

  it("locks the IT report only when the tier lacks it", () => {
    expect(itReportState(price("NEED_UPGRADE"))).toBe("locked");
    expect(itReportState(undefined)).toBe("locked");
    expect(itReportState(price(null))).toBe("open");
    expect(itReportState(price("BUSY"))).toBe("open");
  });

  it("locks export formats, version history and uploads by tier", () => {
    expect(exportState(free)).toBe("open");
    expect(exportState(paid, "active")).toBe("open");
    expect(exportState({ canExport: false })).toBe("locked");
    expect(exportFormatState(free, "pdf")).toBe("open");
    expect(exportFormatState(free, "docx")).toBe("locked");
    expect(exportFormatState(paid, "docx")).toBe("open");
    expect(exportFormatState(paid, "citations")).toBe("open");
    expect(exportFormatState(paid, "docx", "lapsed")).toBe("locked");
    expect(versionHistoryState(free)).toBe("locked");
    expect(versionHistoryState(paid)).toBe("open");
    expect(uploadState(free)).toBe("open");
    expect(uploadState({ uploadKinds: [] })).toBe("locked");
  });

  it("locks higher degrees on Free; any package unlocks every work type", () => {
    expect(lockedWorkTypes(free)).toEqual(["masters-dissertation", "phd-thesis"]);
    expect(lockedWorkTypes(paid)).toEqual([]);
    expect(lockedWorkTypes({ documentKinds: ["lit-review"] })).toEqual(["it-report", "presentation", "masters-dissertation", "phd-thesis"]);
  });

  it("opens the upgrade screen for empty coins, the reserve and locked features, not for busy or email", () => {
    for (const reason of ["OUT_OF_COINS", "RESERVE", "DOC_LOCKED", "NEED_UPGRADE", "EXPORT_LOCKED"] as const) {
      expect(opensUpgradeScreen(reason)).toBe(true);
    }
    expect(opensUpgradeScreen("BUSY")).toBe(false);
    expect(opensUpgradeScreen("EMAIL_UNVERIFIED")).toBe(false);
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

  it("builds package cards for Nigeria and monthly plans abroad", () => {
    const catalogue = PACKAGE_DEFAULTS.map((p) => ({ ...p, processorPlanId: null, active: true }));
    const ng = upgradePlanCards(catalogue, "NG");
    expect(ng.map((c) => c.id)).toEqual(["siwes", "seminar", "project", "intl_pro"]);
    expect(ng[0]).toMatchObject({ price: "₦5,000", coins: "3,500 coins", monthly: false });
    const intl = upgradePlanCards(catalogue, "INTL");
    expect(intl.map((c) => c.id)).toEqual(["intl_student"]);
    expect(intl[0]).toMatchObject({ price: "$10", monthly: true });
    expect(upgradePlanCards(catalogue.map((p) => ({ ...p, active: p.id !== "seminar" })), "NG").map((c) => c.id)).toEqual(["siwes", "project", "intl_pro"]);
  });
});
