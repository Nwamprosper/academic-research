/** Cost labels, the confirm sheet, the zero-balance state and the project overview. */
export const COST_COPY = {
  costs: (coins: number) => `${coins.toLocaleString("en-GB")} ${coins === 1 ? "coin" : "coins"}`,
  confirm: {
    title: "Confirm before we start",
    bodyBefore: "This uses ",
    bodyAfter: " from your balance.",
    confirm: "Confirm",
    cancel: "Cancel",
  },
  zero: {
    title: "You are out of coins",
    body: "Top up or choose a plan to keep going.",
    topUp: "Top up",
  },
  overview: {
    label: "Project overview",
    sectionsLabel: "Project sections",
    tabs: { overview: "Overview", sources: "Sources", files: "Files", versions: "Versions" },
    chaptersTitle: "Chapters",
    chaptersNote: "In the order they will appear in your document.",
    versionsTitle: "Versions and documents",
    versionsEmpty: "Nothing has been created yet. Your versions will appear here.",
    documents: (n: number) => `${n} ${n === 1 ? "document" : "documents"}`,
  },
};
