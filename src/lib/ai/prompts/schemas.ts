import { z } from "zod";

const cited = z
  .string()
  .describe('Grounded text with source labels such as [P1:c3 p.4], or "Not reported in the source." Mathematics in LaTeX ($...$ inline).');
const citedList = z
  .array(cited)
  .describe('One item per point, each with source labels. Use a single item "Not reported in the source." when absent.');

export const detailedSummarySchema = z.object({
  objective: cited,
  researchProblem: cited,
  methodology: cited,
  samplePopulation: cited,
  keyFindings: citedList,
  conclusions: cited,
  limitations: citedList,
  recommendations: citedList,
  keyConcepts: z.array(z.string()).describe("Key concepts or constructs named in the source (no labels needed)."),
  keyStatistics: z
    .array(
      z.object({
        statistic: z
          .string()
          .describe("The statistic with the reported values, in inline LaTeX, e.g. '$\\mathrm{OR} = 1.42$, 95% CI $[1.10, 1.83]$'."),
        context: cited.describe("What the statistic measures, with its source label."),
      }),
    )
    .describe("Only statistics present in the source text. Empty array if none are reported."),
});
export type DetailedSummary = z.infer<typeof detailedSummarySchema>;

export const academicSummarySchema = z.object({
  introduction: cited,
  problem: cited,
  objectives: cited,
  method: cited,
  results: cited,
  discussion: cited,
  conclusion: cited,
});
export type AcademicSummary = z.infer<typeof academicSummarySchema>;

export const extractedFieldsSchema = z.object({
  studyDesign: cited,
  setting: cited,
  samplePopulation: cited,
  sampleSize: cited,
  dataCollection: cited,
  analysis: cited,
  keyFindings: citedList,
  keyStatistics: citedList,
  limitations: citedList,
});
export type ExtractedFields = z.infer<typeof extractedFieldsSchema>;

export const citationCheckSchema = z.object({
  results: z.array(
    z.object({
      claimId: z.string(),
      verdict: z.enum(["supported", "partially_supported", "unsupported"]),
      explanation: z.string().describe("One sentence on what the cited text does or does not say."),
    }),
  ),
});
export type CitationCheck = z.infer<typeof citationCheckSchema>;

export const queryRewriteSchema = z.object({
  queries: z.array(z.string()).describe("3 to 5 concise search queries for academic databases."),
  keywords: z.array(z.string()).describe("Key terms and common synonyms."),
});
export type QueryRewrite = z.infer<typeof queryRewriteSchema>;

export const topicLabelSchema = z.object({
  label: z.string().describe("A short topic label of at most 6 words, in British English."),
});
export type TopicLabel = z.infer<typeof topicLabelSchema>;
