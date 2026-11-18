import "server-only";
import { chunkAbstract, chunkPages, type ChunkOptions } from "./chunk";
import { cleanText } from "./clean-text";
import { cleanPages } from "./clean";
import { extractPdfPages, type ExtractedPdf } from "./extract";
import type { ChunkDraft, DocumentSource, PaperMeta } from "./types";

export const INGEST_LIMITS = {
  timeoutMs: 20_000,
  maxBytes: 25 * 1024 * 1024,
  maxRedirects: 5,
  /** Below this much cleaned text the PDF is treated as scanned / image-only. */
  minTextChars: 1_500,
} as const;

export type FallbackReason =
  | "not_open_access"
  | "no_pdf_url"
  | "blocked_url"
  | "robots_disallowed"
  | "access_denied"
  | "http_error"
  | "not_pdf"
  | "too_large"
  | "timeout"
  | "network_error"
  | "extraction_failed"
  | "no_text_layer";

export class PdfFetchError extends Error {
  constructor(
    readonly reason: FallbackReason,
    message: string,
  ) {
    super(message);
    this.name = "PdfFetchError";
  }
}

export type IngestStatus = "ready" | "abstract_only" | "no_text";

export type IngestResult = {
  paperId: string;
  source: DocumentSource;
  status: IngestStatus;
  pageCount: number | null;
  chunks: ChunkDraft[];
  /** Why full text was not used; null when the PDF was ingested. */
  fallbackReason: FallbackReason | null;
  referencesRemoved: boolean;
  extractedAt: Date;
};

export type IngestDeps = {
  fetchImpl?: typeof fetch;
  extractPages?: (bytes: Uint8Array) => Promise<ExtractedPdf>;
  timeoutMs?: number;
  maxBytes?: number;
  checkRobots?: boolean;
  chunkOptions?: ChunkOptions;
};

const USER_AGENT_TOKEN = "libresci-ingest";

function userAgent(): string {
  const mailto = process.env.OPENALEX_MAILTO?.trim();
  return mailto ? `${USER_AGENT_TOKEN}/1.0 (mailto:${mailto})` : `${USER_AGENT_TOKEN}/1.0`;
}

function isPrivateIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

/**
 * Only public http(s) URLs on default ports. Blocks loopback, link-local, private and literal
 * internal hosts so a stored `oaPdfUrl` cannot be used to probe internal services.
 */
export function isFetchableUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "80" && url.port !== "443") return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host.includes(".") && !host.includes(":")) return false;
  if (host === "localhost" || /\.(localhost|local|internal|lan|home|corp)$/.test(host)) return false;
  if (isPrivateIPv4(host)) return false;
  if (host.includes(":")) {
    if (host === "::1" || host === "::" || /^(fc|fd|fe8|fe9|fea|feb)/.test(host) || host.startsWith("::ffff:")) {
      return false;
    }
  }
  return true;
}

/** Full text is only ever fetched for open-access papers with a legitimate OA PDF link. */
export function fullTextEligibility(paper: Pick<PaperMeta, "isOpenAccess" | "oaPdfUrl">): FallbackReason | null {
  if (!paper.isOpenAccess) return "not_open_access";
  if (!paper.oaPdfUrl) return "no_pdf_url";
  if (!isFetchableUrl(paper.oaPdfUrl)) return "blocked_url";
  return null;
}

type RobotsRule = { allow: boolean; path: string };

function robotsPatternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${regex}${anchored ? "$" : ""}`).test(path);
}

/** RFC 9309 subset: groups by user-agent, longest matching rule wins, Allow wins ties. */
export function robotsAllows(robotsTxt: string, path: string, agentToken = USER_AGENT_TOKEN): boolean {
  const groups: { agents: string[]; rules: RobotsRule[] }[] = [];
  let current: { agents: string[]; rules: RobotsRule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const sep = line.indexOf(":");
    if (sep < 0) continue;
    const key = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === "allow" || key === "disallow") && current) {
      if (value) current.rules.push({ allow: key === "allow", path: value });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }

  const token = agentToken.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && token.startsWith(a)));
  const applicable = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  const rules = applicable.flatMap((g) => g.rules);

  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!robotsPatternMatches(rule.path, path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

async function checkRobots(url: URL, fetchImpl: typeof fetch): Promise<boolean> {
  try {
    const response = await fetchImpl(`${url.origin}/robots.txt`, {
      headers: { "user-agent": userAgent() },
      signal: AbortSignal.timeout(5_000),
      redirect: "follow",
      cache: "no-store",
    });
    if (response.status >= 400 && response.status < 500) return true;
    if (!response.ok) return false;
    const text = (await response.text()).slice(0, 500_000);
    return robotsAllows(text, url.pathname + url.search);
  } catch {
    return false;
  }
}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) throw new PdfFetchError("network_error", "Response had no body");
  const parts: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new PdfFetchError("too_large", `PDF exceeds ${maxBytes} bytes`);
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}

const PDF_TYPES = /^(application\/(pdf|x-pdf|octet-stream|force-download)|binary\/octet-stream)\b/i;

function hasPdfMagic(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}

/**
 * Downloads an open-access PDF for text extraction only. Redirects are followed manually so
 * every hop is re-checked; HTML responses (landing or paywall pages) are rejected.
 */
export async function fetchOpenAccessPdf(rawUrl: string, deps: IngestDeps = {}): Promise<Uint8Array> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const maxBytes = deps.maxBytes ?? INGEST_LIMITS.maxBytes;
  const signal = AbortSignal.timeout(deps.timeoutMs ?? INGEST_LIMITS.timeoutMs);

  let url = rawUrl;
  try {
    for (let hop = 0; hop <= INGEST_LIMITS.maxRedirects; hop++) {
      if (!isFetchableUrl(url)) throw new PdfFetchError("blocked_url", "URL is not a public http(s) address");
      const parsed = new URL(url);
      if (deps.checkRobots !== false && !(await checkRobots(parsed, fetchImpl))) {
        throw new PdfFetchError("robots_disallowed", "robots.txt disallows fetching this PDF");
      }

      const response = await fetchImpl(url, {
        headers: { "user-agent": userAgent(), accept: "application/pdf" },
        redirect: "manual",
        signal,
        cache: "no-store",
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new PdfFetchError("http_error", "Redirect without a location");
        url = new URL(location, url).toString();
        continue;
      }
      if (response.status === 401 || response.status === 402 || response.status === 403) {
        throw new PdfFetchError("access_denied", `Publisher returned ${response.status}`);
      }
      if (!response.ok) throw new PdfFetchError("http_error", `Publisher returned ${response.status}`);

      const type = response.headers.get("content-type") ?? "";
      if (type && !PDF_TYPES.test(type)) throw new PdfFetchError("not_pdf", `Unexpected content type ${type}`);
      const length = Number(response.headers.get("content-length") ?? "0");
      if (length > maxBytes) throw new PdfFetchError("too_large", `PDF exceeds ${maxBytes} bytes`);

      const bytes = await readCapped(response, maxBytes);
      if (!hasPdfMagic(bytes)) throw new PdfFetchError("not_pdf", "Response is not a PDF file");
      return bytes;
    }
    throw new PdfFetchError("http_error", "Too many redirects");
  } catch (error) {
    if (error instanceof PdfFetchError) throw error;
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new PdfFetchError("timeout", "PDF download timed out");
    throw new PdfFetchError("network_error", "PDF download failed");
  }
}

function abstractFallback(paper: PaperMeta, reason: FallbackReason, deps: IngestDeps): IngestResult {
  const abstract = cleanText(paper.abstract);
  const chunks = abstract ? chunkAbstract(abstract, deps.chunkOptions) : [];
  return {
    paperId: paper.id,
    source: "abstract",
    status: chunks.length ? "abstract_only" : "no_text",
    pageCount: null,
    chunks,
    fallbackReason: reason,
    referencesRemoved: false,
    extractedAt: new Date(),
  };
}

/**
 * Ingests one paper: full text from a legitimate OA PDF when possible, otherwise the abstract
 * (marked `source: "abstract"`). Never throws for content problems; the reason is returned.
 */
export async function ingestPaper(paper: PaperMeta, deps: IngestDeps = {}): Promise<IngestResult> {
  const ineligible = fullTextEligibility(paper);
  if (ineligible) return abstractFallback(paper, ineligible, deps);

  let bytes: Uint8Array;
  try {
    bytes = await fetchOpenAccessPdf(paper.oaPdfUrl!, deps);
  } catch (error) {
    return abstractFallback(paper, error instanceof PdfFetchError ? error.reason : "network_error", deps);
  }

  let extracted: ExtractedPdf;
  try {
    extracted = await (deps.extractPages ?? extractPdfPages)(bytes);
  } catch {
    return abstractFallback(paper, "extraction_failed", deps);
  }

  const cleaned = cleanPages(extracted.pages.map((p) => ({ ...p, text: cleanText(p.text) })));
  if (cleaned.totalChars < INGEST_LIMITS.minTextChars) return abstractFallback(paper, "no_text_layer", deps);

  const chunks = chunkPages(cleaned.pages, deps.chunkOptions);
  if (!chunks.length) return abstractFallback(paper, "no_text_layer", deps);

  return {
    paperId: paper.id,
    source: "pdf",
    status: "ready",
    pageCount: extracted.pageCount,
    chunks,
    fallbackReason: null,
    referencesRemoved: cleaned.referencesRemoved,
    extractedAt: new Date(),
  };
}
