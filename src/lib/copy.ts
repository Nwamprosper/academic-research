/** User-facing strings that are expected to change. Keep tone edits here, not in components. */

export const APP_NAME = "Academic Research";

export const HOME_COPY = {
  heading: "What are you researching today?",
  placeholder: "Search a research topic",
  searching: "Finding real papers…",
  recentTitle: "Recent topics",
  trendingLabel: "Trending",
  trendingHint: (works: number) => `${works.toLocaleString()} papers in the last 30 days (OpenAlex)`,
  emptyRecent: "Your topics show up here after your first search.",
};

export type NextStepId = "lit-review" | "background" | "summary" | "save";

export const NEXT_STEP_COPY = {
  prompt: "Okay, what's the move? ✨",
  inputPlaceholder: "Tell us what you need, or pick one below",
  options: [
    { id: "lit-review", label: "Lit review, no cap" },
    { id: "background", label: "Draft my background" },
    { id: "summary", label: "Give me the TL;DR" },
    { id: "save", label: "Just vibing, save for now" },
  ] satisfies { id: NextStepId; label: string }[],
  replies: {
    "lit-review": "Lit reviews are cooking 🍳 Coming soon. Your picks are saved and ready for it.",
    background: "Background drafts are on the way. Coming soon, and your picks are locked in.",
    summary: "TL;DRs drop soon. Hang tight, your picks are saved.",
    save: (count: number) =>
      `Saved ✅ ${count} ${count === 1 ? "paper is" : "papers are"} in this project. Come back anytime.`,
    freeText: "Heard you. Writing tools land soon; for now everything you picked is saved.",
  },
};

export const PICKS_COPY = {
  title: "Your picks",
  empty: "Tap + on a paper to add it here.",
  count: (count: number) => `${count} picked`,
  add: "Add to project",
  remove: "Remove from project",
  failed: "That didn't save. Try again.",
};
