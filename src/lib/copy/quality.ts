/** Priority quality tier: user-facing wording. No accuracy promises: these are checks, not guarantees. */
export const QUALITY_COPY = {
  tier: {
    label: "Quality level",
    standard: "Coursework or undergraduate",
    priority: "Postgraduate, research, or publication",
    standardHint: "Standard sourcing checks.",
    priorityHint:
      "Strict sourcing: every claim must trace to a source you supplied, and claims that cannot be traced are left out. An extra verification pass lists what to confirm. Coin prices are the same.",
    suggest: (tier: "standard" | "priority") =>
      tier === "priority" ? "This looks like postgraduate or publication work. Use the postgraduate level?" : "This looks like coursework. Use the standard level?",
    useSuggestion: "Switch",
    saved: "Quality level updated.",
    failed: "The quality level could not be changed. Please try again.",
  },
  progress: (estimate: string) => `Extra verification of your sources and citations, about ${estimate}.`,
  seconds: (n: number) => `${n} seconds`,
  minutes: (n: number) => (n === 1 ? "1 minute" : `${n} minutes`),
  panel: {
    title: "Please confirm before you submit",
    intro: "These checks compare the text with the sources you supplied. They do not prove it is correct, so please check each item.",
    none: "The checks found nothing to confirm. Still read the text against your sources before you submit.",
    reminder: "Review this against your sources before you submit it. Libresci can make mistakes, and you are responsible for your work.",
    removedTitle: "Left out because no source backs them",
    removedHint: "These sentences were not included. Add a source for any you want to keep.",
    report: "Report an accuracy problem",
  },
  issue: {
    author: "no author is recorded",
    noYear: "no publication year is recorded",
    badYear: (year: number) => `the recorded year (${year}) looks wrong`,
    title: "the recorded title looks incomplete",
    noDoi: "no DOI is recorded",
    badDoi: (doi: string) => `the DOI (${doi}) is not in the usual format`,
  },
  confirm: {
    reference: (title: string, issue: string) => `Reference "${title}": ${issue}. Check it against the publisher's page.`,
    abstractOnly: (title: string) => `"${title}" was read from its abstract only. Check any detail you rely on against the full paper.`,
    freeform: (citation: string) => `A citation that does not match your sources: ${citation}`,
    unknownDoi: (doi: string) => `A DOI that belongs to none of your sources: ${doi}`,
    invalidRefs: (n: number) =>
      n === 1 ? "1 citation could not be matched to your sources and is marked in the text." : `${n} citations could not be matched to your sources and are marked in the text.`,
    figure: (figures: string, sentence: string) => `Figure ${figures} was not found in the passage cited for: "${sentence}"`,
    removed: (n: number) => (n === 1 ? "1 sentence was left out because no source backs it." : `${n} sentences were left out because no source backs them.`),
  },
  report: {
    subject: "Accuracy problem reported",
    label: "What looks wrong? Say which sentence, source or number.",
    send: "Send to support",
    sent: "Thank you. Our team will look at this first.",
    failed: "We could not send that. Please try again.",
  },
} as const;
