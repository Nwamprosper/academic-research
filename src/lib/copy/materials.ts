import type { MaterialsFirstType } from "@/lib/work-types";

/** Materials page of a materials-first project (technical report, case study, capstone, other document). */
export const MATERIALS_COPY = {
  intro: {
    "technical-report": "Your technical report is written from your own work. Add what you have: notes, data, results, drawings or photos.",
    "case-study": "Your case study report is written from your own case. Add what you have: case notes, interviews, records or observations.",
    "capstone-project": "Your capstone project is written from your own work. Add what you have: earlier chapters, data, results or notes.",
    "institution-document": "Your document follows your institution's own format. Add the guideline or a sample, then your materials.",
  } satisfies Record<MaterialsFirstType, string>,
  stepDetails: "1. Project details",
  stepDetailsHint: "Describe your project in your own words, or fill in the fields. Details you leave out appear as placeholders.",
  stepFiles: "2. Your materials",
  stepFilesHint: "Upload anything you have. A description below is enough if you have no files.",
  guideHint:
    "Upload your institution's guideline or a sample document, then switch on \u201cUse as format guide\u201d under it. Your document follows its structure and format.",
  stepDescribe: "3. Describe your work",
  describeHint: "What you did, how you did it and what came out of it. Facts and figures you give here are kept exactly.",
  describeLabel: "Description of your work",
  describePlaceholder:
    "For example: I designed and built a solar-powered water pump for a school farm. I tested it for four weeks; it pumped about 1,200 litres a day...",
  saveDescription: "Save description",
  savingDescription: "Saving",
  descriptionSaved: "Saved",
  descriptionCount: (n: number, max: number) => `${n.toLocaleString("en-GB")} / ${max.toLocaleString("en-GB")}`,
  papersTitle: "Would you like to add research papers on this topic to strengthen your work?",
  papersHint: "Papers add support from published work. You can also write from your materials only.",
  addPapers: "Add research papers",
  continueOwn: "Continue with my materials",
  needMaterials: "Upload a file or save a description of your work first.",
  stillPreparing: "Your files are still being prepared. You can save a description meanwhile.",
  topicLabel: "Topic to search",
  topicPlaceholder: "For example, solar-powered irrigation for small farms",
  search: "Search papers",
  searching: "Searching",
  cancel: "Cancel",
  picked: (n: number) => (n === 1 ? "1 paper picked" : `${n} papers picked`),
  viewPapers: "View papers",
  banner: "Pick the papers you want, then continue to write.",
  backToMaterials: "Back to your materials",
  continueWrite: "Continue to write",
};
