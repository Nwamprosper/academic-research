import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_DEFAULTS } from "@/lib/billing/defaults";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { makeDocx, PDF_HEADER, PNG_HEADER } from "./office-fixtures";

const mocks = vi.hoisted(() => {
  const projectFile = {
    count: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  };
  const db = {
    projectFile,
    project: { findFirst: vi.fn(), deleteMany: vi.fn() },
    export: { findMany: vi.fn() },
    user: { findUniqueOrThrow: vi.fn() },
    usageEvent: { create: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  return {
    db,
    blob: { configured: true, mode: "blob" as "blob" | "local" | "none", blobInfo: vi.fn(), readBlob: vi.fn(), deleteBlobs: vi.fn(), writeTextBlob: vi.fn() },
    canPerform: vi.fn(),
    chargeAction: vi.fn(),
    readImage: vi.fn(),
    imageReadingAvailable: vi.fn(),
    indexProjectFile: vi.fn(),
    analyseFormatGuide: vi.fn(),
    chapterUploadReady: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/billing/config", async () => {
  const { PLAN_DEFAULTS } = await import("@/lib/billing/defaults");
  return { getPlanConfig: async (plan: string) => PLAN_DEFAULTS[plan as keyof typeof PLAN_DEFAULTS] };
});
vi.mock("@/lib/billing/gate", () => ({ canPerform: mocks.canPerform, chargeAction: mocks.chargeAction }));
vi.mock("../blob", () => ({
  blobConfigured: () => mocks.blob.configured,
  storageMode: () => (mocks.blob.configured ? mocks.blob.mode : "none"),
  blobInfo: mocks.blob.blobInfo,
  readBlob: mocks.blob.readBlob,
  deleteBlobs: mocks.blob.deleteBlobs,
  writeTextBlob: mocks.blob.writeTextBlob,
}));
vi.mock("../image", () => ({ IMAGE_TASK: "image-read", readImage: mocks.readImage, imageReadingAvailable: mocks.imageReadingAvailable }));
vi.mock("../index-file", () => ({ indexProjectFile: mocks.indexProjectFile }));
vi.mock("@/lib/templates/format-guide-ai", () => ({ analyseFormatGuide: mocks.analyseFormatGuide }));
vi.mock("@/lib/full-document/runner", () => ({ chapterUploadReady: mocks.chapterUploadReady }));
vi.mock("@/lib/analysis/service", () => ({ deleteDatasetBlobs: async () => {} }));

import {
  authoriseUploadToken,
  deleteProjectFile,
  deleteProjectWithFiles,
  failPendingUpload,
  finaliseUpload,
  localUploadLimit,
  localUploadTarget,
  prepareUpload,
  processProjectFile,
  setFileRole,
  toFileItem,
  UPLOAD_RATE_LIMIT,
  UploadError,
} from "../service";

const E = UPLOADS_COPY.errors;
const USER = "u1";
const MB = 1024 * 1024;
const PAID = PLAN_DEFAULTS.paid;
const NOW = new Date("2026-10-03T12:00:00Z");

type Account = { plan: string; planStatus: string; emailVerified: Date | null; storageBytesUsed: bigint };
let account: Account;

function setCounts({ recent = 0, monthly = 0, pendingBytes = 0 } = {}) {
  mocks.db.projectFile.count.mockImplementation(async ({ where }) => (where.kind ? monthly : recent));
  mocks.db.projectFile.aggregate.mockResolvedValue({ _sum: { bytes: pendingBytes } });
}

const body = (over: Record<string, unknown> = {}) => ({ type: "prepare", projectId: "p1", name: "Thesis draft.pdf", size: 2 * MB, contentType: "application/pdf", ...over });

async function rejection(promise: Promise<unknown>): Promise<UploadError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UploadError);
  return error as UploadError;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.blob.configured = true;
  mocks.blob.mode = "blob";
  account = { plan: "paid", planStatus: "active", emailVerified: new Date(), storageBytesUsed: BigInt(0) };
  mocks.db.user.findUniqueOrThrow.mockImplementation(async () => account);
  mocks.db.project.findFirst.mockImplementation(async ({ where }) => (where.id === "p1" && where.userId === USER ? { id: "p1" } : null));
  mocks.db.$transaction.mockImplementation(async (fn: (tx: typeof mocks.db) => unknown) => fn(mocks.db));
  mocks.db.$executeRaw.mockResolvedValue(1);
  mocks.blob.deleteBlobs.mockResolvedValue(true);
  mocks.db.export.findMany.mockResolvedValue([]);
  setCounts();
});

describe("prepareUpload", () => {
  it("returns a neutral error when storage is not set up", async () => {
    mocks.blob.configured = false;
    const error = await rejection(prepareUpload(USER, body(), NOW));
    expect([error.status, error.message]).toEqual([503, E.notSetUp]);
    expect(mocks.db.projectFile.create).not.toHaveBeenCalled();
  });

  it("creates a pending row whose path uses ids and the sanitised name", async () => {
    const prepared = await prepareUpload(USER, body(), NOW);
    expect(prepared.pathname).toMatch(/^uploads\/u1\/p1\/[0-9a-f]{32}-Thesis-draft\.pdf$/);
    expect(prepared.contentType).toBe("application/pdf");
    expect(prepared.mode).toBe("blob");
    const data = mocks.db.projectFile.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ id: prepared.fileId, userId: USER, projectId: "p1", kind: "pdf", bytes: 2 * MB, status: "pending", blobPath: prepared.pathname });
    expect(data.originalName).toBe("Thesis draft.pdf");
  });

  it("refuses other users' projects", async () => {
    const error = await rejection(prepareUpload("someone-else", body(), NOW));
    expect(error.status).toBe(404);
  });

  it("refuses an older Word file (.doc) with the save-as-.docx message", async () => {
    const error = await rejection(prepareUpload(USER, body({ name: "thesis.doc", contentType: "application/msword" }), NOW));
    expect(error.status).toBe(400);
    expect(error.message).toBe(UPLOADS_COPY.legacyWord);
  });

  it("maps each plan rule to its reason code", async () => {
    const reason = async (over: Record<string, unknown> = {}) => (await rejection(prepareUpload(USER, body(over), NOW))).reason;

    expect(await reason({ name: "virus.exe", contentType: "" })).toBe("TYPE_NOT_ALLOWED");
    expect(await reason({ size: PAID.maxFileBytes + MB })).toBe("FILE_TOO_LARGE");

    setCounts({ monthly: PAID.pdfPerMonth });
    expect(await reason()).toBe("LIMIT_REACHED");
    setCounts();

    account.storageBytesUsed = PAID.storageQuotaBytes - BigInt(MB);
    expect(await reason()).toBe("QUOTA_FULL");
    account.storageBytesUsed = PAID.storageQuotaBytes - BigInt(3 * MB);
    setCounts({ pendingBytes: 2 * MB });
    expect(await reason()).toBe("QUOTA_FULL");
    account.storageBytesUsed = BigInt(0);
    setCounts();

    account.emailVerified = null;
    expect(await reason()).toBe("EMAIL_UNVERIFIED");
    account.emailVerified = new Date();

    account = { ...account, plan: "free", planStatus: "lapsed" };
    expect(await reason()).toBe("NEED_UPGRADE");
    account = { ...account, plan: "free", planStatus: "active" };
    expect(await reason({ name: "photo.png", contentType: "image/png" })).toBe("TYPE_NOT_ALLOWED");
    expect(await reason({ size: 6 * MB })).toBe("FILE_TOO_LARGE");
    setCounts({ monthly: 1 });
    expect(await reason()).toBe("LIMIT_REACHED");
    setCounts();
    expect(mocks.db.projectFile.create).not.toHaveBeenCalled();
  });

  it("lets Free upload one small PDF", async () => {
    account = { ...account, plan: "free" };
    const prepared = await prepareUpload(USER, body(), NOW);
    expect(prepared.contentType).toBe("application/pdf");
    expect(mocks.db.projectFile.create).toHaveBeenCalledTimes(1);
  });

  it("limits token requests per user per minute", async () => {
    setCounts({ recent: UPLOAD_RATE_LIMIT });
    const error = await rejection(prepareUpload(USER, body(), NOW));
    expect([error.status, error.message]).toEqual([429, E.tooMany]);
  });

  it("rejects malformed requests", async () => {
    expect((await rejection(prepareUpload(USER, { type: "prepare", projectId: "p1", name: "a.pdf", size: -1 }, NOW))).status).toBe(400);
  });
});

describe("local development storage", () => {
  const row = { id: "f1", kind: "pdf", bytes: 2 * MB, mime: "application/pdf", blobPath: "uploads/u1/p1/f1-a.pdf" };

  beforeEach(() => {
    mocks.blob.mode = "local";
  });

  it("prepares with every plan check and tells the client to use the local route", async () => {
    const prepared = await prepareUpload(USER, body(), NOW);
    expect(prepared.mode).toBe("local");
    expect((await rejection(prepareUpload(USER, body({ size: PAID.maxFileBytes + MB }), NOW))).reason).toBe("FILE_TOO_LARGE");
    setCounts({ recent: UPLOAD_RATE_LIMIT });
    expect((await rejection(prepareUpload(USER, body(), NOW))).status).toBe(429);
  });

  it("issues no client tokens", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue(row);
    expect((await rejection(authoriseUploadToken(USER, row.blobPath, JSON.stringify({ fileId: "f1" }), NOW))).status).toBe(503);
  });

  it("caps the body at the declared size and never above the plan limit for the kind", () => {
    const student = PLAN_DEFAULTS.paid;
    expect(localUploadLimit(student, "pdf", 2 * MB)).toBe(2 * MB);
    expect(localUploadLimit(student, "pdf", 80 * MB)).toBe(student.maxFileBytes);
    expect(localUploadLimit(student, "image", 40 * MB)).toBe(student.maxImageBytes);
  });

  it("targets only the caller's own recent pending row, at its prepared path", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue(row);
    await expect(localUploadTarget(USER, "f1", NOW)).resolves.toEqual({ fileId: "f1", pathname: row.blobPath, maxBytes: 2 * MB, contentType: "application/pdf" });
    expect(mocks.db.projectFile.findFirst.mock.calls[0][0].where).toMatchObject({ id: "f1", userId: USER, status: "pending" });
    mocks.db.projectFile.findFirst.mockResolvedValue(null);
    expect((await rejection(localUploadTarget(USER, "f1", NOW))).status).toBe(400);
  });

  it("is unavailable outside local mode", async () => {
    mocks.blob.mode = "blob";
    expect((await rejection(localUploadTarget(USER, "f1", NOW))).status).toBe(503);
    mocks.blob.configured = false;
    expect((await rejection(localUploadTarget(USER, "f1", NOW))).status).toBe(503);
  });

  it("fails a rejected pending upload without touching storage", async () => {
    mocks.db.projectFile.updateMany.mockResolvedValue({ count: 1 });
    await failPendingUpload(USER, "f1", "Too large");
    expect(mocks.db.projectFile.updateMany).toHaveBeenCalledWith({
      where: { id: "f1", userId: USER, status: "pending" },
      data: { status: "failed", error: "Too large", blobUrl: "" },
    });
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
  });
});

describe("authoriseUploadToken", () => {
  const row = { id: "f1", kind: "pdf", bytes: 2 * MB, mime: "application/pdf", blobPath: "uploads/u1/p1/f1-a.pdf" };

  it("binds the token to the pending row's path, size and content type", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue(row);
    const options = await authoriseUploadToken(USER, row.blobPath, JSON.stringify({ fileId: "f1" }), NOW);
    expect(options).toMatchObject({
      allowedContentTypes: ["application/pdf"],
      maximumSizeInBytes: 2 * MB,
      addRandomSuffix: false,
      allowOverwrite: false,
      tokenPayload: JSON.stringify({ fileId: "f1" }),
    });
    expect(options.validUntil).toBeGreaterThan(NOW.getTime());
    expect(mocks.db.projectFile.findFirst.mock.calls[0][0].where).toMatchObject({ id: "f1", userId: USER, status: "pending" });
  });

  it("refuses another path, a missing row or a bad payload", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue(row);
    expect((await rejection(authoriseUploadToken(USER, "uploads/u1/p1/other.pdf", JSON.stringify({ fileId: "f1" }), NOW))).status).toBe(400);
    expect((await rejection(authoriseUploadToken(USER, row.blobPath, "not json", NOW))).status).toBe(400);
    mocks.db.projectFile.findFirst.mockResolvedValue(null);
    expect((await rejection(authoriseUploadToken(USER, row.blobPath, JSON.stringify({ fileId: "f1" }), NOW))).status).toBe(400);
  });
});

describe("finaliseUpload", () => {
  const pending = { id: "f1", userId: USER, kind: "pdf", bytes: 4096, blobPath: "uploads/u1/p1/f1-a.pdf", status: "pending" };

  beforeEach(() => {
    mocks.db.projectFile.findFirst.mockResolvedValue(pending);
    mocks.db.projectFile.updateMany.mockResolvedValue({ count: 1 });
    mocks.blob.blobInfo.mockResolvedValue({ url: "https://blob.example/private/f1", size: 4096, contentType: "application/pdf" });
  });

  it("does nothing when the file was already finalised", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue({ ...pending, status: "processing" });
    await expect(finaliseUpload("f1")).resolves.toEqual({ status: "processing", process: false });
    expect(mocks.db.projectFile.updateMany).not.toHaveBeenCalled();
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
  });

  it("deletes a file whose bytes do not match its type, without counting storage", async () => {
    mocks.blob.readBlob.mockResolvedValue(PNG_HEADER);
    await expect(finaliseUpload("f1", { userId: USER })).resolves.toEqual({ status: "failed", process: false });
    expect(mocks.blob.deleteBlobs).toHaveBeenCalledWith([pending.blobPath], { fileId: "f1" });
    expect(mocks.db.projectFile.update).toHaveBeenCalledWith({ where: { id: "f1" }, data: { status: "failed", error: E.typeMismatch, blobUrl: "" } });
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
  });

  it("marks the upload failed when nothing was stored", async () => {
    mocks.blob.blobInfo.mockResolvedValue(null);
    await expect(finaliseUpload("f1")).resolves.toEqual({ status: "failed", process: false });
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
  });

  it("verifies an Office file, counts its storage and hands it to processing", async () => {
    const docx = await makeDocx(["Hello"]);
    mocks.db.projectFile.findFirst.mockResolvedValue({ ...pending, kind: "docx", bytes: docx.length });
    mocks.blob.blobInfo.mockResolvedValue({ url: "https://blob.example/private/f1", size: docx.length, contentType: "x" });
    mocks.blob.readBlob.mockResolvedValue(docx);
    await expect(finaliseUpload("f1")).resolves.toEqual({ status: "uploaded", process: true });
    const [, bytes, , , quota] = mocks.db.$executeRaw.mock.calls[0];
    expect(bytes).toBe(BigInt(docx.length));
    expect(quota).toBe(PLAN_DEFAULTS.paid.storageQuotaBytes);
    expect(mocks.db.projectFile.update).toHaveBeenCalledWith({
      where: { id: "f1" },
      data: { bytes: docx.length, pages: null, blobUrl: "https://blob.example/private/f1", error: null },
    });
  });

  it("rejects (and deletes) an upload that would overflow storage", async () => {
    mocks.blob.readBlob.mockResolvedValue(PDF_HEADER);
    mocks.db.$executeRaw.mockResolvedValue(0);
    mocks.db.projectFile.findFirst.mockResolvedValue({ ...pending, kind: "txt" });
    mocks.blob.readBlob.mockResolvedValue(new TextEncoder().encode("plain notes"));
    await expect(finaliseUpload("f1")).resolves.toEqual({ status: "failed", process: false });
    expect(mocks.blob.deleteBlobs).toHaveBeenCalled();
    expect(mocks.db.projectFile.update.mock.calls[0][0].data.error).toBe(UPLOADS_COPY.reasons.QUOTA_FULL);
  });
});

describe("processProjectFile", () => {
  const file = { id: "f1", userId: USER, projectId: "p1", kind: "txt", bytes: 64, blobPath: "uploads/u1/p1/f1-a.txt" };

  beforeEach(() => {
    mocks.db.projectFile.updateMany.mockResolvedValue({ count: 1 });
    mocks.db.projectFile.findUniqueOrThrow.mockResolvedValue(file);
    mocks.canPerform.mockResolvedValue({ ok: true, cost: 1 });
    mocks.blob.readBlob.mockResolvedValue(new TextEncoder().encode("Interview notes from three schools in Ibadan."));
  });

  it("stores the text, charges once with the file id, and indexes the file straight away", async () => {
    await expect(processProjectFile("f1")).resolves.toBe("ready");
    expect(mocks.blob.writeTextBlob).toHaveBeenCalledWith("derived/u1/p1/f1.txt", "Interview notes from three schools in Ibadan.");
    const ready = mocks.db.projectFile.updateMany.mock.calls[1][0];
    expect(ready.where).toEqual({ id: "f1", status: "processing" });
    expect(ready.data).toMatchObject({ status: "ready", derivedText: "Interview notes from three schools in Ibadan.", coinsCharged: 1 });
    expect(mocks.chargeAction).toHaveBeenCalledWith(USER, "process-file", expect.objectContaining({ projectFileId: "f1", coins: 1 }));
    expect(mocks.indexProjectFile).toHaveBeenCalledWith("f1");
    expect(mocks.chapterUploadReady).toHaveBeenCalledWith("f1");
    expect(mocks.analyseFormatGuide).not.toHaveBeenCalled();
  });

  it("reads the format of a file marked as format guide once it is ready", async () => {
    mocks.db.projectFile.findUniqueOrThrow.mockResolvedValue({ ...file, role: "format_guide" });
    await expect(processProjectFile("f1")).resolves.toBe("ready");
    expect(mocks.analyseFormatGuide).toHaveBeenCalledWith("f1");
    mocks.analyseFormatGuide.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(processProjectFile("f1")).resolves.toBe("ready");
  });

  it("does not charge when the gate refuses", async () => {
    mocks.canPerform.mockResolvedValue({ ok: false, cost: 1, message: "No coins left." });
    await expect(processProjectFile("f1")).resolves.toBe("failed");
    expect(mocks.db.projectFile.update).toHaveBeenCalledWith({ where: { id: "f1" }, data: { status: "failed", error: "No coins left." } });
    expect(mocks.chargeAction).not.toHaveBeenCalled();
  });

  it("explains that images cannot be read yet, keeps the file for a retry and charges nothing", async () => {
    mocks.db.projectFile.findUniqueOrThrow.mockResolvedValue({ ...file, kind: "image" });
    mocks.imageReadingAvailable.mockReturnValue(false);
    await expect(processProjectFile("f1")).resolves.toBe("failed");
    expect(mocks.db.projectFile.update.mock.calls[0][0].data).toEqual({ status: "failed", error: E.imagesUnavailable });
    expect(mocks.readImage).not.toHaveBeenCalled();
    expect(mocks.chargeAction).not.toHaveBeenCalled();
  });

  it("fails without charging when no text can be read", async () => {
    mocks.blob.readBlob.mockResolvedValue(new TextEncoder().encode("   \n "));
    await expect(processProjectFile("f1")).resolves.toBe("failed");
    expect(mocks.db.projectFile.update.mock.calls[0][0].data.error).toBe(E.noText);
    expect(mocks.chargeAction).not.toHaveBeenCalled();
  });

  it("only runs for files that are waiting to be processed", async () => {
    mocks.db.projectFile.updateMany.mockResolvedValue({ count: 0 });
    await expect(processProjectFile("f1")).resolves.toBe("failed");
    expect(mocks.canPerform).not.toHaveBeenCalled();
  });
});

describe("deletion bookkeeping", () => {
  it("deletes both stored objects, the row, and the storage the file counted", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue({ id: "f1", blobPath: "uploads/a", derivedTextPath: "derived/a", blobUrl: "https://x", bytes: 5000 });
    mocks.db.projectFile.deleteMany.mockResolvedValue({ count: 1 });
    await expect(deleteProjectFile(USER, "f1")).resolves.toBe(true);
    expect(mocks.blob.deleteBlobs).toHaveBeenCalledWith(["uploads/a", "derived/a"], { fileId: "f1" });
    expect(mocks.db.projectFile.deleteMany).toHaveBeenCalledWith({ where: { id: "f1", userId: USER } });
    const [sql, bytes] = mocks.db.$executeRaw.mock.calls[0];
    expect(sql.join("?")).toContain("GREATEST(0");
    expect(bytes).toBe(BigInt(5000));
  });

  it("does not decrement storage for files that never passed verification", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue({ id: "f1", blobPath: "uploads/a", derivedTextPath: null, blobUrl: "", bytes: 5000 });
    mocks.db.projectFile.deleteMany.mockResolvedValue({ count: 1 });
    await deleteProjectFile(USER, "f1");
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
  });

  it("refuses other users' files", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue(null);
    await expect(deleteProjectFile("other", "f1")).resolves.toBe(false);
    expect(mocks.blob.deleteBlobs).not.toHaveBeenCalled();
  });

  it("deletes a project's blobs first, then the project and its counted storage", async () => {
    const files = [
      { id: "f1", blobPath: "uploads/1", derivedTextPath: "derived/1", blobUrl: "https://x", bytes: 1000 },
      { id: "f2", blobPath: "uploads/2", derivedTextPath: null, blobUrl: "", bytes: 9999 },
      { id: "f3", blobPath: "uploads/3", derivedTextPath: "derived/3", blobUrl: "https://y", bytes: 500 },
    ];
    const order: string[] = [];
    mocks.db.projectFile.findMany.mockResolvedValue(files);
    mocks.blob.deleteBlobs.mockImplementation(async () => order.push("blobs"));
    mocks.db.project.deleteMany.mockImplementation(async () => {
      order.push("project");
      return { count: 1 };
    });
    await expect(deleteProjectWithFiles(USER, "p1")).resolves.toBe(1);
    expect(order).toEqual(["blobs", "project"]);
    expect(mocks.blob.deleteBlobs.mock.calls[0][0]).toEqual(["uploads/1", "derived/1", "uploads/2", null, "uploads/3", "derived/3"]);
    expect(mocks.db.project.deleteMany).toHaveBeenCalledWith({ where: { id: "p1", userId: USER } });
    expect(mocks.db.$executeRaw.mock.calls[0][1]).toBe(BigInt(1500));
  });

  it("also deletes the project's stored exports and releases their bytes", async () => {
    mocks.db.projectFile.findMany.mockResolvedValue([]);
    mocks.db.export.findMany.mockImplementation(async ({ select }) =>
      select.blobPath ? [{ blobPath: "exports/u1/p1/g1-1.pdf" }] : [{ bytes: 2048 }],
    );
    mocks.db.project.deleteMany.mockResolvedValue({ count: 1 });
    await expect(deleteProjectWithFiles(USER, "p1")).resolves.toBe(1);
    expect(mocks.blob.deleteBlobs.mock.calls[0][0]).toEqual(["exports/u1/p1/g1-1.pdf"]);
    expect(mocks.db.export.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: USER, projectId: "p1", NOT: { blobPath: null } } }));
    expect(mocks.db.$executeRaw.mock.calls[0][1]).toBe(BigInt(2048));
  });

  it("changes nothing when the project is not the caller's", async () => {
    mocks.db.projectFile.findMany.mockResolvedValue([]);
    mocks.db.project.deleteMany.mockResolvedValue({ count: 0 });
    await expect(deleteProjectWithFiles("other", "p1")).resolves.toBe(0);
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
  });
});

describe("file roles", () => {
  beforeEach(() => {
    mocks.db.$transaction.mockImplementation(async (fn: (tx: typeof mocks.db) => unknown) => fn(mocks.db));
    mocks.db.projectFile.updateMany.mockResolvedValue({ count: 1 });
    mocks.db.projectFile.update.mockResolvedValue({});
  });

  it("keeps one format guide per project: the newest replaces the previous one", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue({ id: "f2", projectId: "p1", status: "ready" });
    await expect(setFileRole(USER, "f2", "format_guide")).resolves.toEqual({ ok: true, analyse: true });
    expect(mocks.db.projectFile.findFirst.mock.calls[0][0].where).toEqual({ id: "f2", userId: USER });
    expect(mocks.db.projectFile.updateMany).toHaveBeenCalledWith({
      where: { projectId: "p1", role: "format_guide", NOT: { id: "f2" } },
      data: { role: "material" },
    });
    expect(mocks.db.projectFile.update).toHaveBeenCalledWith({ where: { id: "f2" }, data: { role: "format_guide" } });
  });

  it("returns a guide to material without touching other files", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue({ id: "f2", projectId: "p1", status: "ready" });
    await expect(setFileRole(USER, "f2", "material")).resolves.toEqual({ ok: true, analyse: false });
    expect(mocks.db.projectFile.updateMany).not.toHaveBeenCalled();
    expect(mocks.db.projectFile.update).toHaveBeenCalledWith({ where: { id: "f2" }, data: { role: "material" } });
  });

  it("refuses files that are not ready, or not the caller's", async () => {
    mocks.db.projectFile.findFirst.mockResolvedValue({ id: "f2", projectId: "p1", status: "processing" });
    await expect(setFileRole(USER, "f2", "format_guide")).resolves.toEqual({ ok: false, message: UPLOADS_COPY.formatGuide.notReady });
    mocks.db.projectFile.findFirst.mockResolvedValue(null);
    await expect(setFileRole("other", "f2", "material")).resolves.toEqual({ ok: false, message: E.fileNotFound });
    expect(mocks.db.projectFile.update).not.toHaveBeenCalled();
  });

  it("lists the role with each file (unknown values read as material)", () => {
    const row = {
      id: "f1",
      kind: "docx",
      originalName: "Guide.docx",
      bytes: 10,
      pages: null,
      status: "ready",
      error: null,
      extractedPreview: "x",
      userConfirmedText: false,
      coinsCharged: 1,
      blobUrl: "https://x",
      createdAt: NOW,
      document: null,
      citeMeta: null,
    };
    expect(toFileItem({ ...row, role: "format_guide" }).role).toBe("format_guide");
    expect(toFileItem({ ...row, role: "nonsense" }).role).toBe("material");
  });
});
