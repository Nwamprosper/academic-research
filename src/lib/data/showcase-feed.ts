import type { RecentPaper } from "@/lib/academic/recent-research";
import { SCIENTISTS, type Scientist } from "./scientists";

export type FeedItem =
  | { key: string; kind: "historical"; entry: Scientist }
  | { key: string; kind: "recent"; paper: RecentPaper };

/** Small seeded generator (mulberry32) so the server and the browser shuffle identically. */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Endless shuffled cycle; reshuffles when exhausted without repeating the last item straight away. */
function cycle<T>(list: readonly T[], random: () => number) {
  let queue = shuffle(list, random);
  let last: T | undefined;
  return () => {
    if (queue.length === 0) {
      queue = shuffle(list, random);
      if (queue.length > 1 && queue[0] === last) queue.push(queue.shift() as T);
    }
    last = queue.shift() as T;
    return last;
  };
}

/**
 * Infinite feed for the auth showcase: historical discoveries, alternating with recent papers
 * once they are available. Every visit gets its own seed, so the order differs each time.
 */
export function createFeed(seed: number, historical: readonly Scientist[] = SCIENTISTS) {
  const random = seededRandom(seed);
  const nextHistorical = cycle(historical, random);
  let nextRecent: (() => RecentPaper) | null = null;
  let count = 0;
  let recentTurn = false;

  function next(): FeedItem {
    count += 1;
    const useRecent = nextRecent !== null && recentTurn;
    recentTurn = !recentTurn;
    if (useRecent && nextRecent) return { key: `r${count}`, kind: "recent", paper: nextRecent() };
    return { key: `h${count}`, kind: "historical", entry: nextHistorical() };
  }

  return {
    next,
    take: (n: number) => Array.from({ length: n }, next),
    /** Adds or replaces the recent pool; an empty pool means historical entries only. */
    setRecent(papers: readonly RecentPaper[]) {
      nextRecent = papers.length > 0 ? cycle(papers, random) : null;
      recentTurn = true;
    },
  };
}

export type Feed = ReturnType<typeof createFeed>;
