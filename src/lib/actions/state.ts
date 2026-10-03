export type FormState = {
  error?: string;
  message?: string;
  devResetUrl?: string;
  /** Shown as a link next to `error` when upgrading the plan would help. */
  upgradeHref?: string;
};

export const initialFormState: FormState = {};
