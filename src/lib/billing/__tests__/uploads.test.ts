import { describe, expect, it } from "vitest";
import { PLAN_DEFAULTS } from "../defaults";
import { checkUploadAllowed, kindsInGroup, monthlyUploadLimit, monthStart, uploadGroup, type PlanLimits } from "../logic";

const free = PLAN_DEFAULTS.free as PlanLimits;
const student = PLAN_DEFAULTS.student as PlanLimits;
const pro = PLAN_DEFAULTS.pro as PlanLimits;
const MB = 1024 * 1024;

const verified = { emailVerified: true, planStatus: "active" };
const ok = { kind: "pdf", bytes: MB, storageBytesUsed: 0, monthlyCount: 0 };

describe("upload allowances", () => {
  it("gives images their own allowance and groups documents by plan", () => {
    expect(uploadGroup(student, "image")).toBe("image");
    expect(uploadGroup({ uploadKinds: ["pdf", "image"] }, "pdf")).toBe("pdf");
    expect(uploadGroup(student, "pdf")).toBe("file");
    expect(kindsInGroup(student, "docx")).toEqual(["pdf", "docx"]);
    expect(uploadGroup(pro, "pdf")).toBe("file");
    expect(uploadGroup(pro, "xlsx")).toBe("file");
    expect(kindsInGroup(pro, "docx")).toEqual(["pdf", "docx", "pptx", "txt", "md", "csv", "xlsx"]);
    expect(kindsInGroup(student, "image")).toEqual(["image"]);
    expect(monthlyUploadLimit(student, "pdf")).toBe(15);
    expect(monthlyUploadLimit(student, "image")).toBe(20);
    expect(monthlyUploadLimit(pro, "csv")).toBe(60);
  });

  it("checks the account before the file", () => {
    expect(checkUploadAllowed({ ...free, uploadKinds: [] }, verified, ok)).toBe("NEED_UPGRADE");
    expect(checkUploadAllowed(free, { ...verified, emailVerified: false }, ok)).toBe("EMAIL_UNVERIFIED");
    expect(checkUploadAllowed(free, verified, ok)).toBeNull();
    expect(uploadGroup(free, "pdf")).toBe("pdf");
    expect(monthlyUploadLimit(free, "pdf")).toBe(1);
    expect(checkUploadAllowed(student, { ...verified, emailVerified: false }, ok)).toBe("EMAIL_UNVERIFIED");
    expect(checkUploadAllowed(student, { ...verified, planStatus: "lapsed" }, ok)).toBe("NEED_UPGRADE");
    expect(checkUploadAllowed(student, verified, ok)).toBeNull();
  });

  it("returns the reason codes for type, size, count and storage", () => {
    expect(checkUploadAllowed(student, verified, { ...ok, kind: "docx" })).toBeNull();
    expect(checkUploadAllowed(student, verified, { ...ok, kind: "xlsx" })).toBe("TYPE_NOT_ALLOWED");
    expect(checkUploadAllowed(student, verified, { ...ok, kind: "image", bytes: 11 * MB })).toBe("FILE_TOO_LARGE");
    expect(checkUploadAllowed(pro, verified, { ...ok, bytes: 50 * MB })).toBeNull();
    expect(checkUploadAllowed(pro, verified, { ...ok, bytes: 50 * MB + 1 })).toBe("FILE_TOO_LARGE");
    expect(checkUploadAllowed(student, verified, { ...ok, monthlyCount: 14 })).toBeNull();
    expect(checkUploadAllowed(student, verified, { ...ok, monthlyCount: 15 })).toBe("LIMIT_REACHED");
    expect(checkUploadAllowed(student, verified, { ...ok, storageBytesUsed: 499 * MB })).toBeNull();
    expect(checkUploadAllowed(student, verified, { ...ok, storageBytesUsed: 499 * MB + 1 })).toBe("QUOTA_FULL");
  });

  it("counts the calendar month in West Africa Time", () => {
    // 23:30 UTC on 31 October is already 1 November in Lagos (UTC+1).
    expect(monthStart(new Date("2026-10-31T23:30:00Z")).toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(monthStart(new Date("2026-10-31T22:30:00Z")).toISOString()).toBe("2026-09-30T23:00:00.000Z");
    expect(monthStart(new Date("2026-01-01T00:00:00Z")).toISOString()).toBe("2025-12-31T23:00:00.000Z");
  });
});
