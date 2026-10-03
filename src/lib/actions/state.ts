export type FormState = {
  error?: string;
  message?: string;
  devResetUrl?: string;
  /** Shown as a link next to `error` when upgrading the plan would help. */
  upgradeHref?: string;
  /** Academic sources were busy: "retry" re-runs the search automatically, "wait" asks the user to try later. */
  busy?: "retry" | "wait";
};

export const initialFormState: FormState = {};
