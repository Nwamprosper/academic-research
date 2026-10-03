import { WELCOME_COPY, type TimeOfDay } from "@/lib/copy/welcome";
import { formatName } from "@/lib/format-name";

export const LAST_PROMPT_KEY = "homePromptLast";

const MAX_NAME_LENGTH = 24;
const MAX_TOPIC_LENGTH = 40;

/** First word of the display name; null for missing, email-like or overly long names. */
export function firstName(name: string | null | undefined): string | null {
  const first = formatName(formatName(name).split(" ")[0]);
  if (!first || first.includes("@") || first.length > MAX_NAME_LENGTH) return null;
  return first;
}

export function timeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

export function greetingFor(name: string | null, time: TimeOfDay): string {
  return name ? WELCOME_COPY.greeting[time](name) : WELCOME_COPY.greetingNoName;
}

function shortTopic(topic: string): string {
  const trimmed = topic.trim();
  if (trimmed.length <= MAX_TOPIC_LENGTH) return trimmed;
  const cut = trimmed.slice(0, MAX_TOPIC_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export type WelcomePrompt = { id: string; text: string };

/** Every prompt that fits the moment. Ids are stable so the last one shown can be remembered. */
export function promptPool(time: TimeOfDay, recentTopic?: string | null): WelcomePrompt[] {
  const pool = WELCOME_COPY.prompts.map((text, i) => ({ id: `g${i}`, text }));
  WELCOME_COPY.timePrompts[time].forEach((text, i) => pool.push({ id: `${time}${i}`, text }));
  const topic = recentTopic?.trim();
  if (topic) {
    WELCOME_COPY.topicPrompts.forEach((line, i) => pool.push({ id: `topic${i}`, text: line(shortTopic(topic)) }));
  }
  return pool;
}

/** Picks a prompt at random, never the one shown last time (when there is any alternative). */
export function pickPrompt(pool: WelcomePrompt[], lastId: string | null, random: () => number = Math.random): WelcomePrompt {
  const choices = pool.length > 1 ? pool.filter((p) => p.id !== lastId) : pool;
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
}

function readLastPromptId(): string | null {
  try {
    return localStorage.getItem(LAST_PROMPT_KEY);
  } catch {
    return null;
  }
}

export function rememberPrompt(id: string) {
  try {
    localStorage.setItem(LAST_PROMPT_KEY, id);
  } catch {
    // Storage may be unavailable (private mode); repeats are then merely possible.
  }
}

/** Browser only: uses the local clock, localStorage and randomness. */
export function chooseWelcome(name: string | null, recentTopic?: string | null, now: Date = new Date()) {
  const time = timeOfDay(now.getHours());
  const prompt = pickPrompt(promptPool(time, recentTopic), readLastPromptId());
  return { greeting: greetingFor(name, time), prompt };
}
