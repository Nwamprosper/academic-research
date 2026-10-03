import "server-only";

/**
 * Every OpenAlex request goes through here. OpenAlex allows about 10 requests a second per client, and the home
 * dashboard alone fires a dozen on a cold cache, so requests are spaced out, background ones yield to user
 * searches, and 429 / 5xx responses are retried with backoff (honouring Retry-After).
 */

const MIN_GAP_MS = 130;
const MAX_IN_FLIGHT = 4;
/** After a 429, background requests wait this long so a user search can get through. */
const BACKGROUND_COOLDOWN_MS = 5_000;
const MAX_RETRY_WAIT_MS = 4_000;
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

export type OpenAlexLane = "user" | "background";

type Waiter = { resolve: () => void; lane: OpenAlexLane };

const queue: Waiter[] = [];
let inFlight = 0;
let lastStart = 0;
let backgroundPausedUntil = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function pump() {
  if (timer) return;
  while (queue.length > 0 && inFlight < MAX_IN_FLIGHT) {
    const now = Date.now();
    const userIndex = queue.findIndex((w) => w.lane === "user");
    const index = userIndex >= 0 ? userIndex : now >= backgroundPausedUntil ? 0 : -1;
    const wait = Math.max(lastStart + MIN_GAP_MS - now, index < 0 ? backgroundPausedUntil - now : 0);
    if (index < 0 || wait > 0) {
      timer = setTimeout(() => {
        timer = null;
        pump();
      }, Math.max(wait, 10));
      return;
    }
    const [next] = queue.splice(index, 1);
    inFlight++;
    lastStart = now;
    next.resolve();
  }
}

function acquire(lane: OpenAlexLane): Promise<void> {
  return new Promise((resolve) => {
    queue.push({ resolve, lane });
    pump();
  });
}

function release() {
  inFlight--;
  pump();
}

function retryDelay(response: Response | null, attempt: number): number {
  const header = response?.headers.get("retry-after");
  const seconds = header ? Number(header) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, MAX_RETRY_WAIT_MS);
  return Math.min(600 * 2 ** attempt, MAX_RETRY_WAIT_MS) + Math.floor(Math.random() * 250);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type OpenAlexFetchInit = Omit<RequestInit, "signal"> & {
  next?: { revalidate?: number | false };
  timeoutMs?: number;
  lane?: OpenAlexLane;
  /** Extra attempts after the first (default 3 for user requests, 1 for background ones). */
  retries?: number;
};

/**
 * Fetches an OpenAlex URL through the shared queue. Returns the last response (which may still be an error
 * status after the retries); throws only when the network failed on every attempt.
 */
export async function openAlexFetch(url: string, init: OpenAlexFetchInit = {}): Promise<Response> {
  const { timeoutMs = 15_000, lane = "background", retries, ...rest } = init;
  const maxRetries = retries ?? (lane === "user" ? 3 : 1);
  const headers = { Accept: "application/json", ...(rest.headers as Record<string, string> | undefined) };

  for (let attempt = 0; ; attempt++) {
    await acquire(lane);
    let response: Response | null = null;
    let failure: unknown = null;
    try {
      response = await fetch(url, { ...rest, headers, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      failure = error;
    } finally {
      release();
    }

    if (response?.status === 429) backgroundPausedUntil = Date.now() + BACKGROUND_COOLDOWN_MS;
    const retryable = failure !== null || (response !== null && RETRY_STATUS.has(response.status));
    if (!retryable || attempt >= maxRetries) {
      if (response) return response;
      throw failure;
    }
    await sleep(retryDelay(response, attempt));
  }
}

/** For tests: clears the queue state between cases. */
export function resetOpenAlexQueue() {
  queue.length = 0;
  inFlight = 0;
  lastStart = 0;
  backgroundPausedUntil = 0;
  if (timer) clearTimeout(timer);
  timer = null;
}
