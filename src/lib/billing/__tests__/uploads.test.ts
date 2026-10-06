import { describe, expect, it } from "vitest";
import { PLAN_DEFAULTS } from "../defaults";
import { checkUploadAllowed, kindsInGroup, monthlyUploadLimit, monthStart, uploadGroup, type PlanLimits } from "../logic";

const free = PLAN_DEFAULTS.free as PlanLimits;
const paid = PLAN_DEFAULTS.paid as PlanLimits;
const MB = 1024 * 1024;

const verified = { emailVerified: true, planStatus: "active" };
const ok = { kind: "pdf", bytes: MB, storageBytesUsed: 0, monthlyCount: 0 };

describe("upload allowances", () => {
  it("gives images their own allowance and groups documents by tier", () => {
    expect(uploadGroup(paid, "image")).toBe("image");
    expect(uploadGroup({ uploadKinds: ["pdf", "image"] }, "pdf")).toBe("pdf");
    expect(uploadGroup(paid, "pdf")).toBe("file");
    expect(uploadGroup(paid, "xlsx")).toBe("file");
    expect(kindsInGroup(paid, "docx")).toEqual(["pdf", "docx", "pptx", "txt", "md", "csv", "xlsx"]);
    expect(kindsInGroup(paid, "image")).toEqual(["image"]);
    expect(monthlyUploadLimit(paid, "csv")).toBe(60);
    expect(monthlyUploadLimit(paid, "image")).toBe(100);
  });

  it("checks the account before the file", () => {
    expect(checkUploadAllowed({ ...free, uploadKinds: [] }, verified, ok)).toBe("NEED_UPGRADE");
    expect(checkUploadAllowed(free, { ...verified, emailVerified: false }, ok)).toBe("EMAIL_UNVERIFIED");
    expect(checkUploadAllowed(free, verified, ok)).toBeNull();
    expect(checkUploadAllowed(free, { ...verified, planStatus: "lapsed" }, ok)).toBe("NEED_UPGRADE");
    expect(uploadGroup(free, "pdf")).toBe("pdf");
    expect(monthlyUploadLimit(free, "pdf")).toBe(1);
    expect(checkUploadAllowed(paid, verified, ok)).toBeNull();
  });

  it("returns the reason codes for type, size, count and storage", () => {
    expect(checkUploadAllowed(free, verified, { ...ok, kind: "docx" })).toBe("TYPE_NOT_ALLOWED");
    expect(checkUploadAllowed(paid, verified, { ...ok, kind: "image", bytes: 11 * MB })).toBe("FILE_TOO_LARGE");
    expect(checkUploadAllowed(paid, verified, { ...ok, bytes: 50 * MB })).toBeNull();
    expect(checkUploadAllowed(paid, verified, { ...ok, bytes: 50 * MB + 1 })).toBe("FILE_TOO_LARGE");
    expect(checkUploadAllowed(paid, verified, { ...ok, monthlyCount: 59 })).toBeNull();
    expect(checkUploadAllowed(paid, verified, { ...ok, monthlyCount: 60 })).toBe("LIMIT_REACHED");
    expect(checkUploadAllowed(free, verified, { ...ok, storageBytesUsed: 49 * MB })).toBeNull();
    expect(checkUploadAllowed(free, verified, { ...ok, storageBytesUsed: 49 * MB + 1 })).toBe("QUOTA_FULL");
  });

  it("counts the calendar month in West Africa Time", () => {
    expect(monthStart(new Date("2026-10-31T23:30:00Z")).toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(monthStart(new Date("2026-10-31T22:30:00Z")).toISOString()).toBe("2026-09-30T23:00:00.000Z");
    expect(monthStart(new Date("2026-01-01T00:00:00Z")).toISOString()).toBe("2025-12-31T23:00:00.000Z");
  });
});
