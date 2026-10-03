import { describe, expect, it, vi } from "vitest";
import { fetchOpenAccessPdf, fullTextEligibility, ingestPaper, isFetchableUrl, robotsAllows } from "../ingest";
import { paper, sentences } from "./fixtures";

const PDF_BYTES = new TextEncoder().encode("%PDF-1.7\nfake body");

function response(body: BodyInit | null, init: ResponseInit & { headers?: Record<string, string> } = {}) {
  return new Response(body, init);
}

/** Routes robots.txt to 404 (allowed) and everything else to `handler`. */
function fakeFetch(handler: (url: string) => Response | Promise<Response>) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", { status: 404 });
    return handler(url);
  }) as unknown as typeof fetch;
}

describe("isFetchableUrl", () => {
  it.each(["https://arxiv.org/pdf/2101.00001", "http://europepmc.org/articles/x.pdf"])("allows %s", (u) => {
    expect(isFetchableUrl(u)).toBe(true);
  });
  it.each([
    "ftp://example.org/a.pdf",
    "http://localhost/a.pdf",
    "http://127.0.0.1/a.pdf",
    "http://10.0.0.5/a.pdf",
    "http://192.168.1.1/a.pdf",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/a.pdf",
    "https://user:pw@example.org/a.pdf",
    "https://example.org:8443/a.pdf",
    "http://intranet/a.pdf",
    "not a url",
  ])("blocks %s", (u) => {
    expect(isFetchableUrl(u)).toBe(false);
  });
});

describe("fullTextEligibility", () => {
  it("never fetches paywalled papers", () => {
    expect(fullTextEligibility({ isOpenAccess: false, oaPdfUrl: "https://x.org/a.pdf" })).toBe("not_open_access");
    expect(fullTextEligibility({ isOpenAccess: true, oaPdfUrl: null })).toBe("no_pdf_url");
    expect(fullTextEligibility({ isOpenAccess: true, oaPdfUrl: "http://127.0.0.1/a.pdf" })).toBe("blocked_url");
    expect(fullTextEligibility({ isOpenAccess: true, oaPdfUrl: "https://x.org/a.pdf" })).toBeNull();
  });
});

describe("robotsAllows", () => {
  const robots = `User-agent: *\nDisallow: /private/\nAllow: /private/open/\n\nUser-agent: badbot\nDisallow: /`;
  it("applies longest-match rules for the wildcard group", () => {
    expect(robotsAllows(robots, "/papers/a.pdf")).toBe(true);
    expect(robotsAllows(robots, "/private/a.pdf")).toBe(false);
    expect(robotsAllows(robots, "/private/open/a.pdf")).toBe(true);
  });
  it("prefers a group naming our agent", () => {
    expect(robotsAllows("User-agent: academic-research\nDisallow: /pdf\n\nUser-agent: *\nDisallow:", "/pdf/1")).toBe(false);
  });
  it("supports * and $ patterns", () => {
    expect(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a/b.pdf")).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a/b.pdf?x=1")).toBe(true);
  });
});

describe("fetchOpenAccessPdf", () => {
  it("returns bytes for a real PDF", async () => {
    const fetchImpl = fakeFetch(() => response(PDF_BYTES, { headers: { "content-type": "application/pdf" } }));
    const bytes = await fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl });
    expect(new TextDecoder().decode(bytes)).toContain("%PDF-1.7");
  });

  it("rejects HTML landing or paywall pages", async () => {
    const fetchImpl = fakeFetch(() => response("<html>Sign in</html>", { headers: { "content-type": "text/html" } }));
    await expect(fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl })).rejects.toMatchObject({ reason: "not_pdf" });
  });

  it("rejects octet-stream bodies without the PDF signature", async () => {
    const fetchImpl = fakeFetch(() => response("hello", { headers: { "content-type": "application/octet-stream" } }));
    await expect(fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl })).rejects.toMatchObject({ reason: "not_pdf" });
  });

  it("enforces the size cap while streaming", async () => {
    const big = new Uint8Array(2048);
    big.set(PDF_BYTES);
    const fetchImpl = fakeFetch(() => response(big, { headers: { "content-type": "application/pdf" } }));
    await expect(fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl, maxBytes: 1024 })).rejects.toMatchObject({
      reason: "too_large",
    });
  });

  it("treats 401/402/403 as access denied", async () => {
    const fetchImpl = fakeFetch(() => response("no", { status: 403 }));
    await expect(fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl })).rejects.toMatchObject({ reason: "access_denied" });
  });

  it("re-checks every redirect hop", async () => {
    const fetchImpl = fakeFetch(() => response(null, { status: 302, headers: { location: "http://127.0.0.1/secret.pdf" } }));
    await expect(fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl })).rejects.toMatchObject({ reason: "blocked_url" });
  });

  it("honours robots.txt", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) =>
      String(input).endsWith("/robots.txt") ? response("User-agent: *\nDisallow: /") : response(PDF_BYTES),
    ) as unknown as typeof fetch;
    await expect(fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl })).rejects.toMatchObject({
      reason: "robots_disallowed",
    });
  });

  it("maps timeouts", async () => {
    const fetchImpl = fakeFetch(() => {
      throw new DOMException("timed out", "TimeoutError");
    });
    await expect(fetchOpenAccessPdf("https://repo.example.org/a.pdf", { fetchImpl })).rejects.toMatchObject({ reason: "timeout" });
  });
});

describe("ingestPaper", () => {
  const oa = paper({
    id: "p1",
    isOpenAccess: true,
    oaPdfUrl: "https://repo.example.org/a.pdf",
    abstract: "This study examines phonics.",
  });

  it("falls back to the abstract for paywalled papers without any network call", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await ingestPaper({ ...oa, isOpenAccess: false }, { fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toMatchObject({ source: "abstract", status: "abstract_only", fallbackReason: "not_open_access" });
    expect(result.chunks[0]).toMatchObject({ page: null, section: "Abstract" });
  });

  it("reports no_text when there is neither PDF nor abstract", async () => {
    const result = await ingestPaper(paper({ id: "p2" }));
    expect(result).toMatchObject({ source: "abstract", status: "no_text", chunks: [] });
  });

  it("ingests an OA PDF into page-numbered chunks", async () => {
    const fetchImpl = fakeFetch(() => response(PDF_BYTES, { headers: { "content-type": "application/pdf" } }));
    const extractPages = vi.fn(async () => ({
      pageCount: 2,
      pages: [
        { page: 1, text: `Introduction\n\n${sentences(25)}` },
        { page: 2, text: `Results\n\n${sentences(25, "The effect")}` },
      ],
    }));
    const result = await ingestPaper(oa, { fetchImpl, extractPages });
    expect(result).toMatchObject({ source: "pdf", status: "ready", pageCount: 2, fallbackReason: null });
    expect(result.chunks.length).toBeGreaterThan(0);
    expect(result.chunks.every((c) => c.page === 1 || c.page === 2)).toBe(true);
  });

  it("falls back when the PDF has no text layer", async () => {
    const fetchImpl = fakeFetch(() => response(PDF_BYTES, { headers: { "content-type": "application/pdf" } }));
    const extractPages = async () => ({ pageCount: 1, pages: [{ page: 1, text: "  " }] });
    const result = await ingestPaper(oa, { fetchImpl, extractPages });
    expect(result).toMatchObject({ source: "abstract", fallbackReason: "no_text_layer" });
  });

  it("falls back when extraction throws", async () => {
    const fetchImpl = fakeFetch(() => response(PDF_BYTES, { headers: { "content-type": "application/pdf" } }));
    const result = await ingestPaper(oa, {
      fetchImpl,
      extractPages: async () => {
        throw new Error("bad pdf");
      },
    });
    expect(result).toMatchObject({ source: "abstract", fallbackReason: "extraction_failed" });
  });
});
