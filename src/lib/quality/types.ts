/** What the extra verification pass found, stored in `Generation.validation.quality`. */
export type ConfirmItem = {
  kind: "reference" | "citation" | "figure" | "claims" | "source";
  text: string;
};

export type QualityReport = {
  tier: "priority";
  /** Claims left out because no supplied or verified source backed them (first 20, shortened). */
  removed: string[];
  removedCount: number;
  /** The "Please confirm" list: things the user should check against the sources before submitting. */
  confirm: ConfirmItem[];
};
