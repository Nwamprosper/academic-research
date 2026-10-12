/** Loading and progress wording. Formal British English; visible labels end with an ellipsis. */
export const LOADING_COPY = {
  default: "Loading…",
  working: "Please wait…",
  searching: "Searching academic sources…",
  applyingFilters: "Applying filters…",
  addingPaper: "Adding to the selected papers…",
  removingPaper: "Removing from the selected papers…",
  addingToProject: "Adding to the project…",
  removingFromProject: "Removing from the project…",
  pages: {
    home: "Loading the home page…",
    project: "Opening the project…",
    output: "Opening the document…",
    paper: "Opening the paper…",
    account: "Loading your account…",
    write: "Loading…",
    research: "Loading research…",
    projects: "Loading your projects…",
  },
} as const;

/** Shown when a page or action fails unexpectedly. */
export const ERROR_COPY = {
  title: "Something went wrong",
  body: "That did not go through. Please try again; your work is saved.",
  retry: "Try again",
  retrying: "Trying again…",
  home: "Go to the home page",
  action: "That did not go through. Please try again.",
} as const;
