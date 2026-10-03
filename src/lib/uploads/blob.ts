import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { del, get, head, put } from "@vercel/blob";
import { readCapped } from "./stream";

/**
 * Private Vercel Blob store. Objects are written with `access: "private"`, read only on the server
 * with the read-write token and streamed to the owner through our routes; blob URLs never reach the client.
 *
 * Without a token, development (any `NODE_ENV` other than `production`) falls back to a local folder
 * (`.local-storage`, or `LOCAL_STORAGE_DIR`) so uploads and exports can be tried without a store.
 */
export const BLOB_ACCESS = "private" as const;

/** `blob`: Vercel Blob; `local`: development folder on this computer; `none`: storage not set up. */
export type StorageMode = "blob" | "local" | "none";

export function storageMode(env: Partial<Record<string, string | undefined>> = process.env): StorageMode {
  if (env.BLOB_READ_WRITE_TOKEN?.trim()) return "blob";
  if (env.NODE_ENV !== "production") return "local";
  return "none";
}

/** True when some storage is available (Vercel Blob, or the local development folder). */
export function blobConfigured(): boolean {
  return storageMode() !== "none";
}

export class BlobUnavailableError extends Error {
  constructor() {
    super("BLOB_READ_WRITE_TOKEN is not set");
    this.name = "BlobUnavailableError";
  }
}

function currentMode(): "blob" | "local" {
  const mode = storageMode();
  if (mode === "none") throw new BlobUnavailableError();
  return mode;
}

export function localStorageRoot(): string {
  // Runtime-only path: without the ignore hints the bundler traces the whole project into the build output.
  return path.resolve(
    /*turbopackIgnore: true*/ /*webpackIgnore: true*/ process.env.LOCAL_STORAGE_DIR?.trim() ||
      path.join(/*turbopackIgnore: true*/ /*webpackIgnore: true*/ process.cwd(), ".local-storage"),
  );
}

export class InvalidPathnameError extends Error {
  constructor() {
    super("Invalid storage pathname");
    this.name = "InvalidPathnameError";
  }
}

const META_SUFFIX = ".meta.json";

/** Maps a storage pathname to a file under `root`, refusing anything that could escape it. */
export function localPath(pathname: string, root = localStorageRoot()): string {
  if (
    !pathname ||
    pathname.length > 1024 ||
    pathname.includes("..") ||
    pathname.includes("\\") ||
    pathname.includes(":") ||
    pathname.includes("\0") ||
    pathname.startsWith("/") ||
    pathname.endsWith("/") ||
    pathname.endsWith(META_SUFFIX) ||
    path.isAbsolute(pathname) ||
    pathname.split("/").some((segment) => segment === "" || segment === ".")
  ) {
    throw new InvalidPathnameError();
  }
  const base = path.resolve(root);
  const full = path.resolve(base, ...pathname.split("/"));
  const relative = path.relative(base, full);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new InvalidPathnameError();
  return full;
}

function isMissing(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

async function localContentType(full: string): Promise<string> {
  try {
    const meta = JSON.parse(await readFile(full + META_SUFFIX, "utf8")) as { contentType?: unknown };
    return typeof meta.contentType === "string" ? meta.contentType : "application/octet-stream";
  } catch {
    return "application/octet-stream";
  }
}

async function localStat(full: string): Promise<number | null> {
  try {
    const info = await stat(full);
    return info.isFile() ? info.size : null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

async function localWrite(pathname: string, body: string | Uint8Array, contentType: string, overwrite: boolean): Promise<void> {
  const full = localPath(pathname);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, body, { flag: overwrite ? "w" : "wx" });
  await writeFile(full + META_SUFFIX, JSON.stringify({ contentType }), "utf8");
}

export type BlobInfo = { url: string; size: number; contentType: string };

export async function blobInfo(pathname: string): Promise<BlobInfo | null> {
  if (currentMode() === "local") {
    const full = localPath(pathname);
    const size = await localStat(full);
    if (size === null) return null;
    return { url: `local:${pathname}`, size, contentType: await localContentType(full) };
  }
  try {
    const result = await head(pathname);
    return { url: result.url, size: result.size, contentType: result.contentType };
  } catch (error) {
    if (error instanceof Error && error.name === "BlobNotFoundError") return null;
    throw error;
  }
}

/** Streams a private object (null when missing). */
export async function openBlob(pathname: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number; contentType: string } | null> {
  if (currentMode() === "local") {
    const full = localPath(pathname);
    const size = await localStat(full);
    if (size === null) return null;
    const stream = Readable.toWeb(createReadStream(full)) as unknown as ReadableStream<Uint8Array>;
    return { stream, size, contentType: await localContentType(full) };
  }
  const result = await get(pathname, { access: BLOB_ACCESS, useCache: false });
  if (!result || result.statusCode !== 200) return null;
  return { stream: result.stream, size: result.blob.size, contentType: result.blob.contentType };
}

/** Reads a private object into memory, refusing anything larger than `maxBytes`. */
export async function readBlob(pathname: string, maxBytes: number): Promise<Uint8Array | null> {
  const opened = await openBlob(pathname);
  if (!opened) return null;
  if (opened.size > maxBytes) {
    await opened.stream.cancel().catch(() => {});
    throw new Error("Blob exceeds the allowed size");
  }
  const bytes = await readCapped(opened.stream, maxBytes);
  if (!bytes) throw new Error("Blob exceeds the allowed size");
  return bytes;
}

export async function writeTextBlob(pathname: string, text: string): Promise<void> {
  const contentType = "text/plain; charset=utf-8";
  if (currentMode() === "local") return localWrite(pathname, text, contentType, true);
  await put(pathname, text, {
    access: BLOB_ACCESS,
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

/** Writes a private binary object at an exact path (never overwrites). */
export async function writeBlob(pathname: string, body: Uint8Array, contentType: string): Promise<void> {
  if (currentMode() === "local") return localWrite(pathname, body, contentType, false);
  await put(pathname, Buffer.from(body), {
    access: BLOB_ACCESS,
    contentType,
    addRandomSuffix: false,
    allowOverwrite: false,
  });
}

async function localDelete(pathnames: string[]): Promise<void> {
  for (const pathname of pathnames) {
    const full = localPath(pathname);
    await rm(full, { force: true });
    await rm(full + META_SUFFIX, { force: true });
  }
}

/** Best-effort delete; failures are logged (never thrown) so database cleanup always proceeds. */
export async function deleteBlobs(pathnames: (string | null | undefined)[], context: Record<string, unknown> = {}): Promise<boolean> {
  const paths = pathnames.filter((p): p is string => Boolean(p));
  if (!paths.length) return true;
  const mode = storageMode();
  if (mode === "none") {
    console.warn(JSON.stringify({ event: "blob.delete_skipped", reason: "not_configured", count: paths.length, ...context }));
    return false;
  }
  try {
    if (mode === "local") await localDelete(paths);
    else await del(paths);
    return true;
  } catch (error) {
    console.error(
      JSON.stringify({ event: "blob.delete_failed", count: paths.length, error: error instanceof Error ? error.name : "UnknownError", ...context }),
    );
    return false;
  }
}
