/**
 * Default wording for the Dedication and Acknowledgements pages of an industrial-training report.
 * Pure and client-safe. The wizard offers these drafts for the student to edit, and the export falls back
 * to them when the student wrote nothing. Only names and bodies the student gave are used; every other
 * person or contribution stays a visible [placeholder]. Nothing is invented.
 */
import type { Brief } from "@/lib/brief/schema";

type Source = Partial<Pick<Brief, "institution" | "department" | "supervisor" | "training_organization" | "company_supervisor" | "company_director">>;

const given = (value: string | undefined, placeholder: string): string => (value?.trim() ? value.trim() : placeholder);

export function dedicationDraft(): string {
  return "This report is dedicated to [parents' names] and to [other people you wish to dedicate this report to].";
}

export function acknowledgementDraft(brief: Source = {}): string {
  const institution = given(brief.institution, "[name of institution]");
  const department = given(brief.department, "[name of department]");
  const supervisor = given(brief.supervisor, "[name of institutional supervisor]");
  const company = given(brief.training_organization, "[name of company]");
  const companySupervisor = given(brief.company_supervisor, "[name of company supervisor]");
  const management = brief.company_director?.trim()
    ? `the management and staff of ${company}, especially ${brief.company_director.trim()},`
    : `the management and staff of ${company}`;
  return [
    "I give thanks to God [delete this line if you prefer not to include it] for the strength, health and opportunity to complete this training and this report.",
    "I am grateful to my parents, [parents' names], for their love, prayers and support throughout my training.",
    `I appreciate ${institution}, and the ${department}, for the opportunity to take part in the Students' Industrial Work Experience Scheme (SIWES). My sincere thanks go to my institutional supervisor, ${supervisor}, for guidance during the training.`,
    `I thank ${management} for accepting me for the training, and my company supervisor, ${companySupervisor}, for supervising my work and sharing knowledge with me.`,
    "I also thank [other people who contributed, such as colleagues, friends or siblings] for their support.",
  ].join("\n\n");
}

/** The wording printed on the page: what the student wrote, else the draft. */
export function frontPagesFor(brief: Source & { dedication_text?: string; acknowledgement_text?: string }): { dedication: string; acknowledgement: string } {
  return {
    dedication: brief.dedication_text?.trim() || dedicationDraft(),
    acknowledgement: brief.acknowledgement_text?.trim() || acknowledgementDraft(brief),
  };
}
