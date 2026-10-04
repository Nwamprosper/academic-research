/**
 * Choices made on the details page that are not part of the project brief (study type, research
 * questions, hypotheses). They are held in the browser session until the document starts, then sent
 * with the start request. Client-only.
 */
import { STUDY_TYPES, type StudyType } from "./types";

export type SetupChoices = {
  studyType: StudyType;
  questions: string;
  hypotheses: string;
};

export const DEFAULT_CHOICES: SetupChoices = {
  studyType: "quantitative",
  questions: "",
  hypotheses: "",
};

const key = (projectId: string) => `full-document-setup:${projectId}`;

export function readSetupChoices(projectId: string): SetupChoices {
  try {
    const raw = window.sessionStorage.getItem(key(projectId));
    if (!raw) return DEFAULT_CHOICES;
    const parsed = JSON.parse(raw) as Partial<SetupChoices>;
    return {
      studyType: STUDY_TYPES.includes(parsed.studyType as StudyType) ? (parsed.studyType as StudyType) : DEFAULT_CHOICES.studyType,
      questions: typeof parsed.questions === "string" ? parsed.questions.slice(0, 4000) : "",
      hypotheses: typeof parsed.hypotheses === "string" ? parsed.hypotheses.slice(0, 4000) : "",
    };
  } catch {
    return DEFAULT_CHOICES;
  }
}

export function saveSetupChoices(projectId: string, choices: SetupChoices): void {
  try {
    window.sessionStorage.setItem(key(projectId), JSON.stringify(choices));
  } catch {
    // Private browsing or storage full: the defaults are used instead.
  }
}

export function clearSetupChoices(projectId: string): void {
  try {
    window.sessionStorage.removeItem(key(projectId));
  } catch {
    // Nothing to clear.
  }
}

/** One non-empty line per item, at most 12 (what the start action accepts). */
export function choiceLines(value: string): string[] {
  return value
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
}
