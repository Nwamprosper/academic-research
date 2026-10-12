import type { WorkType } from "@/lib/work-types";

/** The Write tab: work types in four families, the institution option, "Help me choose" and the start step. */
export const WRITE_COPY = {
  title: "Write",
  subtitle: "What are you writing? Pick one and we will take you to the first step.",
  stepOf: (step: number, total: number) => `Step ${step} of ${total}`,
  locked: "Upgrade",
  chooseStep: "Choose what to write",
  startStep: "Start",
  families: [
    { title: "Degree work", types: ["undergraduate-project", "masters-dissertation", "phd-thesis"] },
    {
      title: "Papers and proposals",
      types: ["literature-review", "journal-article", "conference-paper", "seminar-paper", "term-paper", "research-proposal", "grant-proposal"],
    },
    { title: "Reports", types: ["technical-report", "case-study", "capstone-project", "it-report"] },
    { title: "Slides", types: ["presentation"] },
  ] satisfies { title: string; types: WorkType[] }[],
  institution: { label: "My institution's own format", hint: "Your school gave you its own template or guide." },
  helpMe: {
    button: "Help me choose",
    intro: "Pick the line that sounds most like your task.",
    options: [
      { ask: "My final-year project for a bachelor's degree or HND", type: "undergraduate-project" },
      { ask: "My master's dissertation", type: "masters-dissertation" },
      { ask: "A PhD thesis", type: "phd-thesis" },
      { ask: "A review of what has already been published", type: "literature-review" },
      { ask: "A paper to submit to a journal", type: "journal-article" },
      { ask: "A plan for research I have not started yet", type: "research-proposal" },
      { ask: "My industrial training (SIWES) report", type: "it-report" },
      { ask: "Slides for a talk or defence", type: "presentation" },
    ] satisfies { ask: string; type: WorkType }[],
  },
  brief: {
    title: "What happens next",
    search: "We find papers on your topic. You pick the sources you trust, then choose what to create from them.",
    guided: "We open a guided page and walk you through it step by step.",
    materials: "You add your own files or a short description first. Papers are optional.",
    change: "Change",
  },
};
