import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openAlexFetch, resetOpenAlexQueue } from "../openalex-fetch";

const ok = () => new Response("{}", { status: 200 });
const tooMany = (retryAfter?: string) =>
  new Response("", { status: 429, headers: retryAfter ? { "retry-after": retryAfter } : {} });

describe("openAlexFetch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetOpenAlexQueue();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retries a 429 and returns the later success", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(tooMany("1")).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    const pending = openAlexFetch("https://api.openalex.org/works", { lane: "user" });
    await vi.runAllTimersAsync();
    expect((await pending).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns the last error response once the retries are spent", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => tooMany());
    vi.stubGlobal("fetch", fetchMock);
    const pending = openAlexFetch("https://api.openalex.org/works", { lane: "user", retries: 2 });
    await vi.runAllTimersAsync();
    expect((await pending).status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry a client error", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const pending = openAlexFetch("https://api.openalex.org/works", { lane: "user" });
    await vi.runAllTimersAsync();
    expect((await pending).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws when the network fails on every attempt", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const pending = openAlexFetch("https://api.openalex.org/works", { retries: 1 });
    const settled = pending.catch((error: Error) => error.message);
    await vi.runAllTimersAsync();
    expect(await settled).toBe("offline");
  });

  it("starts user requests before queued background ones", async () => {
    const order: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        order.push(url);
        return ok();
      }),
    );
    const requests = [
      ...Array.from({ length: 6 }, (_, i) => openAlexFetch(`bg-${i}`)),
      openAlexFetch("user", { lane: "user" }),
    ];
    await vi.runAllTimersAsync();
    await Promise.all(requests);
    expect(order.indexOf("user")).toBeLessThan(order.indexOf("bg-5"));
  });
});
