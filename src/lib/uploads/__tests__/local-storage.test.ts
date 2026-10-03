import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const vercel = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn(), head: vi.fn(), del: vi.fn() }));
vi.mock("@vercel/blob", () => vercel);

import { blobConfigured, blobInfo, deleteBlobs, InvalidPathnameError, localPath, openBlob, readBlob, storageMode, writeBlob, writeTextBlob } from "../blob";
import { readCapped } from "../stream";

function streamOf(...chunks: number[][]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    },
  });
}

describe("storageMode", () => {
  it("uses Vercel Blob whenever a token is set", () => {
    expect(storageMode({ BLOB_READ_WRITE_TOKEN: "x", NODE_ENV: "production" })).toBe("blob");
    expect(storageMode({ BLOB_READ_WRITE_TOKEN: "x", NODE_ENV: "development" })).toBe("blob");
  });

  it("falls back to local storage outside production only", () => {
    expect(storageMode({ BLOB_READ_WRITE_TOKEN: "", NODE_ENV: "development" })).toBe("local");
    expect(storageMode({ BLOB_READ_WRITE_TOKEN: "  ", NODE_ENV: "test" })).toBe("local");
    expect(storageMode({ NODE_ENV: undefined })).toBe("local");
    expect(storageMode({ BLOB_READ_WRITE_TOKEN: "", NODE_ENV: "production" })).toBe("none");
  });

  it("reports storage as configured unless the mode is none", () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(blobConfigured()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect(blobConfigured()).toBe(true);
  });
});

describe("localPath", () => {
  const root = path.resolve(tmpdir(), "storage-root");

  it("maps app pathnames under the root", () => {
    expect(localPath("uploads/u1/p1/f1-a.pdf", root)).toBe(path.join(root, "uploads", "u1", "p1", "f1-a.pdf"));
    expect(localPath("exports/u1/p1/g1-1.pdf", root)).toBe(path.join(root, "exports", "u1", "p1", "g1-1.pdf"));
  });

  it.each([
    "",
    "../secret.txt",
    "uploads/../../secret.txt",
    "uploads/..",
    "..",
    "/etc/passwd",
    "C:/Windows/win.ini",
    "C:secret.txt",
    "uploads\\u1\\a.pdf",
    "uploads//a.pdf",
    "uploads/./a.pdf",
    "uploads/",
    "uploads/a.pdf\0.txt",
    "uploads/a.pdf.meta.json",
  ])("rejects %j", (pathname) => {
    expect(() => localPath(pathname, root)).toThrow(InvalidPathnameError);
  });
});

describe("local storage round trip", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "local-storage-"));
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOCAL_STORAGE_DIR", dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes, reads, streams and deletes without calling Vercel Blob", async () => {
    const pathname = "uploads/u1/p1/f1-a.pdf";
    const bytes = new TextEncoder().encode("%PDF-1.4 test");
    await writeBlob(pathname, bytes, "application/pdf");

    await expect(blobInfo(pathname)).resolves.toEqual({ url: `local:${pathname}`, size: bytes.length, contentType: "application/pdf" });
    await expect(readBlob(pathname, 1024)).resolves.toEqual(bytes);
    await expect(readBlob(pathname, 4)).rejects.toThrow("exceeds");

    const opened = await openBlob(pathname);
    expect(opened?.size).toBe(bytes.length);
    expect(await new Response(opened!.stream).text()).toBe("%PDF-1.4 test");

    await expect(writeBlob(pathname, bytes, "application/pdf")).rejects.toMatchObject({ code: "EEXIST" });

    await writeTextBlob("derived/u1/p1/f1.txt", "first");
    await writeTextBlob("derived/u1/p1/f1.txt", "second");
    expect(new TextDecoder().decode((await readBlob("derived/u1/p1/f1.txt", 100))!)).toBe("second");
    expect((await blobInfo("derived/u1/p1/f1.txt"))?.contentType).toBe("text/plain; charset=utf-8");

    await expect(deleteBlobs([pathname, "derived/u1/p1/f1.txt", null])).resolves.toBe(true);
    await expect(blobInfo(pathname)).resolves.toBeNull();
    await expect(openBlob("derived/u1/p1/f1.txt")).resolves.toBeNull();
    expect(await readdir(path.join(dir, "uploads", "u1", "p1"))).toEqual([]);
    for (const fn of Object.values(vercel)) expect(fn).not.toHaveBeenCalled();
  });

  it("returns null for missing files and refuses traversal", async () => {
    await expect(blobInfo("uploads/u1/p1/missing.pdf")).resolves.toBeNull();
    await expect(readBlob("uploads/u1/p1/missing.pdf", 10)).resolves.toBeNull();
    await expect(writeBlob("../escape.pdf", new Uint8Array([1]), "application/pdf")).rejects.toThrow(InvalidPathnameError);
    await expect(deleteBlobs(["../escape.pdf"])).resolves.toBe(false);
  });

  it("does nothing when storage is not set up", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(writeBlob("uploads/u1/p1/a.pdf", new Uint8Array([1]), "application/pdf")).rejects.toThrow("BLOB_READ_WRITE_TOKEN");
    await expect(deleteBlobs(["uploads/u1/p1/a.pdf"])).resolves.toBe(false);
  });
});

describe("readCapped", () => {
  it("collects a stream up to the cap", async () => {
    await expect(readCapped(streamOf([1, 2], [3]), 3)).resolves.toEqual(new Uint8Array([1, 2, 3]));
  });

  it("stops as soon as the cap is exceeded", async () => {
    await expect(readCapped(streamOf([1, 2], [3, 4]), 3)).resolves.toBeNull();
    await expect(readCapped(streamOf([1, 2, 3, 4]), 0)).resolves.toBeNull();
  });
});
