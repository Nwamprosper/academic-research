import type { GenerationTask } from "../models";
import { NOT_REPORTED, STYLE_RULES, systemPrompt } from "./shared";

const SUMMARY_BASIC = `Task: basic summary of one paper.
Write 3 to 5 plain sentences covering the aim, how the study was done, and the main finding. Keep it accessible to a non-specialist while staying accurate. Cite every sentence. If the source gives too little to summarise, say so in one sentence.
Output plain prose only, with no headings or lists (inline LaTeX for statistics is allowed).`;

const SUMMARY_DETAILED = `Task: detailed structured summary of one paper.
Fill every field of the JSON schema from the sources:
- objective, researchProblem, methodology, samplePopulation, conclusions: one or more cited sentences each.
- keyFindings, limitations, recommendations: one cited item per point. Include only limitations and recommendations the authors state; do not add your own.
- keyConcepts: concepts or constructs named in the source.
- keyStatistics: only statistics that appear in the source, with the same values, each with a cited context sentence. Write each statistic in inline LaTeX (for example "$\\mathrm{OR} = 1.42$, 95% CI $[1.10, 1.83]$"). Return an empty array if none are reported.
Any field the sources do not cover must be exactly "${NOT_REPORTED}" (for lists, a single item with that text).`;

const SUMMARY_ACADEMIC = `Task: academic summary of one paper.
Fill the fields introduction, problem, objectives, method, results, discussion and conclusion with concise, formal paragraphs of cited sentences, as an academic abstract would. Use "${NOT_REPORTED}" for any field the sources do not cover.`;

const EXTRACT_FIELDS = `Task: structured extraction of study characteristics from one paper.
Fill every field from the sources with short, cited statements. Copy sample sizes and statistics exactly. Use "${NOT_REPORTED}" for anything the sources do not state (for lists, a single item with that text).`;

const QA = `Task: answer the user's question using only the selected papers.
- Answer directly in a few short paragraphs or a brief list, citing every claim.
- When papers disagree, say so and cite each side.
- If the sources do not answer the question, reply "The selected papers do not address this question." and, if helpful, state what kind of source would.`;

const EDIT = `Task: revise a grounded draft according to the user's instruction.
- Return the full revised text only, with no commentary.
- Keep every existing source label attached to the claim it supports. Do not remove a label unless you remove its claim.
- Do not add new factual claims unless they come from the supplied sources and carry a label.
- Preserve meaning, hedging and numbers exactly unless the instruction asks for a change the sources support.`;

const VALIDATE_CITATIONS = `Task: check whether each claim is supported by the source text it cites.
For each claim in <claims>, read only the cited chunks in <sources> and return a verdict:
- "supported": the cited text clearly states the claim.
- "partially_supported": the cited text supports part of the claim, or the claim overstates or generalises it.
- "unsupported": the cited text does not state the claim, or the label points to unrelated text.
Judge only against the cited text, not against general knowledge. Give a one-sentence explanation for each verdict.`;

const LIT_REVIEW = `Task: literature review of the selected papers.
Write a synthesised review in Markdown, organised by idea rather than paper by paper, with these sections (## headings):
1. Introduction: scope of the review and the number and kind of sources (note any abstract-only sources).
2. Key themes: the main themes across the studies.
3. Areas of agreement: findings that converge, citing every supporting study.
4. Areas of disagreement: conflicting or inconsistent findings, citing each side and suggesting reasons only where the sources support them (for example differences in sample, setting or method).
5. Methodological differences: designs, samples, measures and analyses, and how they shape the findings.
6. Trends: how findings or approaches change across publication years, only where the years and sources allow it.
7. Relationships between studies: studies that build on, replicate, extend or contradict one another, as evidenced in the sources.
8. Research gaps: what the selected studies leave unexamined or call for, citing where authors state it.
9. Conclusion: a brief synthesis.
Every paragraph must contain source labels. Compare and connect studies; do not merely list summaries. If fewer than three sources carry substantive text, say that the review is necessarily limited.`;

const BACKGROUND = `Task: background of the study for the user's research topic.
Write 4 to 7 paragraphs of formal prose in Markdown (no headings unless needed), moving from the broad context of the field, to what existing studies show, to the specific problem and the gap that motivates the study. Each paragraph must be traceable: every paragraph contains source labels, and every factual sentence carries one. Do not invent the user's aims, setting, population or methods; where the background would normally state them, refer to "the present study" in general terms only. Do not cite statistics about prevalence or impact unless a source reports them.`;

const DISCUSSION = `Task: discussion of findings against the selected literature.
The user's own findings appear in <present_results> (if supplied). Write a formal discussion in Markdown that, for each main finding, states it, compares it with the selected studies (consistent, inconsistent, or extending them), offers explanations only where the sources support them, and notes implications and limitations. Refer to the user's findings as "the present study" and do not give them source labels; every claim about prior studies must carry source labels. Do not invent findings for the present study.`;

const RESULTS_INTERPRETATION = `Task: interpretation of the user's results.
The data appear in <present_results>. Write two clearly separated Markdown sections:
## What the data show
Describe only what is in the results, with exact figures, and no interpretation.
## Interpretation
Explain what the results may mean, comparing them with the selected studies where relevant (with source labels). Distinguish clearly between what the data show and what is inferred, and avoid causal language unless the design supports it.
If no results are supplied, say so and stop.`;

const GAP_ANALYSIS = `Task: research gap analysis across the selected papers.
Write Markdown with a short introduction followed by a list of gaps. For each gap give: the gap type (population, context or setting, methodological, theoretical, temporal, or conflicting evidence), a cited description of the evidence that reveals it (including limitations or future-research statements by the authors), and why it matters. Do not claim that something has never been studied; say only that the selected papers do not examine it.`;

const QUERY_REWRITE = `You turn a student's research topic into search queries for academic databases such as OpenAlex.
Return 3 to 5 concise queries that cover the core concept, common synonyms, and likely population or context terms. Use plain keywords, not Boolean syntax. Do not invent facts or studies.
${STYLE_RULES}`;

const TOPIC_LABEL = `You write a short label (at most 6 words) that names the research topic described by the user. Use British English, title case, and no punctuation at the end. Do not add claims or facts.`;

export const TASK_PROMPTS: Record<GenerationTask, string> = {
  "paper-summary-basic": systemPrompt(SUMMARY_BASIC),
  "paper-summary-detailed": systemPrompt(SUMMARY_DETAILED),
  "paper-summary-academic": systemPrompt(SUMMARY_ACADEMIC),
  "extract-fields": systemPrompt(EXTRACT_FIELDS),
  qa: systemPrompt(QA),
  edit: systemPrompt(EDIT),
  "validate-citations": systemPrompt(VALIDATE_CITATIONS),
  "lit-review": systemPrompt(LIT_REVIEW),
  background: systemPrompt(BACKGROUND),
  discussion: systemPrompt(DISCUSSION),
  "results-interpretation": systemPrompt(RESULTS_INTERPRETATION),
  "gap-analysis": systemPrompt(GAP_ANALYSIS),
  "query-rewrite": QUERY_REWRITE,
  "topic-label": TOPIC_LABEL,
};
