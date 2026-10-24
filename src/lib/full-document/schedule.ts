import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";

/**
 * Chaining full document segments. Each segment runs in its own invocation of the internal route
 * `POST /api/documents/[id]/advance`, which answers 202 at once and does the work in `after()`; when a
 * segment ends, the route calls itself for the next one. A nested `after()` would stay inside the same
 * invocation (and its duration limit), so the next segment is requested over HTTP instead. Requests are
 * signed with an HMAC of the document id and a timestamp (key: CRON_SECRET, else AUTH_SECRET), valid for
 * ten minutes. If the request cannot be made, the segment runs in this process instead; a stuck segment
 * is picked up again by the progress page and the clean-up job.
 */

export const ADVANCE_HEADER = "x-advance-token";
const TOKEN_TTL_MS = 10 * 60 * 1000;

function signingKey(): string | null {
  const key = process.env.CRON_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  return key || null;
}

const sign = (key: string, documentId: string, at: number) => createHmac("sha256", key).update(`full-document:${documentId}:${at}`).digest("hex");

export function advanceToken(documentId: string, now = Date.now()): string | null {
  const key = signingKey();
  return key ? `${now}.${sign(key, documentId, now)}` : null;
}

export function verifyAdvanceToken(documentId: string, token: string | null, now = Date.now()): boolean {
  const key = signingKey();
  if (!key || !token) return false;
  const [atText, mac] = token.split(".");
  const at = Number(atText);
  if (!Number.isFinite(at) || !mac || Math.abs(now - at) > TOKEN_TTL_MS) return false;
  const expected = Buffer.from(sign(key, documentId, at));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** This deployment's own origin. */
export function selfOrigin(): string {
  const app = process.env.APP_URL?.trim();
  if (app) return app.replace(/\/+$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/**
 * Requests the next segment of a document. Resolves once the route accepted it (or the local fallback
 * started). `local` runs a segment in this process; it is only used when the route cannot be reached.
 * Inside a request the fallback is registered with `after()` so the platform keeps the invocation alive for
 * it. The advance route itself passes `fallback: "none"`: it has already used its time, so a lost hand-off is
 * left to the recovery sweep (`resumeStuckDocuments`), which counts it and ends the document with a message
 * when it keeps failing. Returns "failed" in that case.
 */
export async function requestAdvance(
  documentId: string,
  local: () => Promise<unknown>,
  route: "documents" | "generations" = "documents",
  options: { fallback?: "local" | "none" } = {},
): Promise<"requested" | "local" | "failed"> {
  const token = advanceToken(documentId);
  if (token && process.env.FULL_DOCUMENT_INLINE !== "1") {
    try {
      const response = await fetch(`${selfOrigin()}/api/${route}/${encodeURIComponent(documentId)}/advance`, {
        method: "POST",
        headers: { [ADVANCE_HEADER]: token },
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
      if (response.status === 202 || response.ok) return "requested";
      console.error(JSON.stringify({ event: "full_document.advance_rejected", documentId, status: response.status }));
    } catch (error) {
      console.error(JSON.stringify({ event: "full_document.advance_unreachable", documentId, error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  if (options.fallback === "none") return "failed";
  const run = () =>
    local().catch((error) => {
      console.error(JSON.stringify({ event: "full_document.local_advance_failed", documentId, error: error instanceof Error ? error.name : "UnknownError" }));
    });
  try {
    after(run);
  } catch {
    // Outside a request (scripts, tests): nothing keeps the process alive for us, so run it here.
    void run();
  }
  return "local";
}
