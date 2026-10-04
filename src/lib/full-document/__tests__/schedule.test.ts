import { afterEach, describe, expect, it, vi } from "vitest";
import { advanceToken, requestAdvance, verifyAdvanceToken } from "../schedule";

describe("chaining segments", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("signs advance requests per document and refuses old or foreign tokens", () => {
    vi.stubEnv("CRON_SECRET", "test-signing-key");
    const now = 1_700_000_000_000;
    const token = advanceToken("doc1", now)!;
    expect(verifyAdvanceToken("doc1", token, now + 1000)).toBe(true);
    expect(verifyAdvanceToken("doc2", token, now)).toBe(false);
    expect(verifyAdvanceToken("doc1", token, now + 11 * 60 * 1000)).toBe(false);
    expect(verifyAdvanceToken("doc1", "garbage", now)).toBe(false);
    expect(verifyAdvanceToken("doc1", null, now)).toBe(false);
  });

  it("refuses everything without a signing key", () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("AUTH_SECRET", "");
    expect(advanceToken("doc1")).toBeNull();
    expect(verifyAdvanceToken("doc1", "1.abc")).toBe(false);
  });

  it("requests the next segment over HTTP, and runs it here when the route cannot be reached", async () => {
    vi.stubEnv("CRON_SECRET", "test-signing-key");
    vi.stubEnv("APP_URL", "http://localhost:3999");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    const local = vi.fn().mockResolvedValue(undefined);
    expect(await requestAdvance("doc1", local)).toBe("requested");
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:3999/api/documents/doc1/advance");
    expect(local).not.toHaveBeenCalled();

    fetchMock.mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await requestAdvance("doc1", local)).toBe("local");
    expect(local).toHaveBeenCalledTimes(1);
  });

  it("runs locally in scripts", async () => {
    vi.stubEnv("CRON_SECRET", "test-signing-key");
    vi.stubEnv("FULL_DOCUMENT_INLINE", "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const local = vi.fn().mockResolvedValue(undefined);
    expect(await requestAdvance("doc1", local)).toBe("local");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
