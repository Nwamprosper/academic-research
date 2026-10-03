export type TimeOfDay = "morning" | "afternoon" | "evening" | "night";

export const WELCOME_COPY = {
  greeting: {
    morning: (name: string) => `Good morning, ${name}`,
    afternoon: (name: string) => `Good afternoon, ${name}`,
    evening: (name: string) => `Good evening, ${name}`,
    night: (name: string) => `Welcome back, ${name}`,
  } satisfies Record<TimeOfDay, (name: string) => string>,
  /** Shown when the account has no usable name. */
  greetingNoName: "Welcome back",
  /** Invisible server-rendered placeholder: the longest greeting, so it reserves enough room. */
  placeholder: (name: string | null) => (name ? `Good afternoon, ${name}` : "Welcome back"),
  prompts: [
    "What would you like to explore today?",
    "Which question shall we investigate next?",
    "Ready to continue your research?",
    "What topic is on your desk today?",
    "Where shall your enquiry begin today?",
    "Which area of study would you like to examine?",
    "What would you like to read about today?",
    "Which line of enquiry shall we follow next?",
    "What are you hoping to learn more about?",
    "Which subject deserves a closer look today?",
    "What research question is on your mind?",
    "Which body of literature shall we survey today?",
    "What would you like to understand better today?",
    "Which debate in your field shall we look into?",
    "Shall we find the sources for your next chapter?",
    "What evidence are you looking for today?",
    "Which theme would you like to trace through the literature?",
    "Where would you like to take your research next?",
    "What idea would you like to test against the literature?",
    "Which studies would you like to compare today?",
  ],
  timePrompts: {
    morning: [
      "What shall we begin the day with?",
      "A fresh morning for a new question. Where shall we start?",
    ],
    afternoon: [
      "What would you like to explore this afternoon?",
      "Which question shall we take up this afternoon?",
    ],
    evening: [
      "What would you like to explore this evening?",
      "A quiet evening for reading. What shall we look into?",
    ],
    night: [
      "Working late? Let us find what you need.",
      "What would you like to look into before you rest?",
    ],
  } satisfies Record<TimeOfDay, string[]>,
  topicPrompts: [
    (topic: string) => `Pick up where you left off on “${topic}”?`,
    (topic: string) => `Shall we return to “${topic}”, or begin something new?`,
  ],
};
