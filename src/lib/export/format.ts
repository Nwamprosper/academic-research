/**
 * Chapter openers. The layout of a document (page, type, spacing, numbering, preliminary pages) comes
 * from its resolved academic template: see `src/lib/templates/layout.ts`. Client-safe.
 */
import type { ChapterStyle } from "@/lib/templates/schema";

const NUMBER_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const WORD_NUMBER = new Map(NUMBER_WORDS.map((w, i) => [w.toLowerCase(), i]));

export type ChapterOpener = { number: number; label: string; title: string };

/** "CHAPTER THREE", "CHAPTER 3" or "3" for chapter 3 in the given style. */
export function chapterLabel(number: number, style: ChapterStyle = "CHAPTER ONE"): string {
  if (style === "1") return String(number);
  if (style === "CHAPTER 1") return `CHAPTER ${number}`;
  return `CHAPTER ${(NUMBER_WORDS[number] ?? String(number)).toUpperCase()}`;
}

/**
 * "Chapter 3: Training activities" (or "Chapter Three – Training activities") → { number: 3,
 * label: "CHAPTER THREE", title: "Training activities" } in the given style; otherwise null.
 */
export function chapterOpener(heading: string, style: ChapterStyle = "CHAPTER ONE"): ChapterOpener | null {
  const m = heading.trim().match(/^chapter\s+(\d{1,2}|[a-z]+)\s*(?:[:.\-\u2013\u2014]\s*(.*))?$/i);
  if (!m) return null;
  const number = /^\d/.test(m[1]) ? Number(m[1]) : WORD_NUMBER.get(m[1].toLowerCase());
  if (!number) return null;
  return { number, label: chapterLabel(number, style), title: (m[2] ?? "").trim() };
}
