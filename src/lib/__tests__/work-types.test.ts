import { describe, expect, it } from "vitest";
import { buildPrompt } from "@/lib/ai/prompts";
import { buildWorkTypeBlock } from "@/lib/ai/prompts/work-type";
import { buildContext } from "@/lib/rag/context";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { homeInputFor } from "@/lib/home-input";
import { guidedProjectFields } from "@/lib/projects/guided";
import {
  DEFAULT_WORK_TYPE,
  homeRouteFor,
  isMaterialsFirst,
  MATERIALS_FIRST_WORK_TYPES,
  normaliseWorkType,
  RESEARCH_WORK_TYPES,
  resolveProjectType,
  WORK_TYPE_MENU,
  WORK_TYPES,
} from "@/lib/work-types";

describe("work types", () => {
  it("keeps every stored type, with General research as the default", () => {
    expect(WORK_TYPES).toEqual([
      "general",
      "undergraduate-project",
      "nd-project",
      "masters-dissertation",
      "phd-thesis",
      "research-proposal",
      "seminar-paper",
      "term-paper",
      "literature-review",
      "journal-article",
      "conference-paper",
      "grant-proposal",
      "technical-report",
      "case-study",
      "capstone-project",
      "institution-document",
      "it-report",
      "presentation",
    ]);
    expect(DEFAULT_WORK_TYPE).toBe("general");
    expect(WORK_TYPE_COPY.label).toBe("What are you working on?");
    expect(WORK_TYPE_COPY.labels.general).toBe("General research");
    expect(WORK_TYPE_COPY.labels["it-report"]).toBe("SIWES / Industrial training report");
    expect(WORK_TYPE_COPY.labels.presentation).toBe("Academic presentation");
    expect(WORK_TYPE_COPY.labels["term-paper"]).toBe("Academic essay");
    expect(WORK_TYPE_COPY.labels["institution-document"]).toBe("Other institution-specific document");
  });

  it("lists the menu in the owner's order, without ND project", () => {
    expect(WORK_TYPE_MENU).toEqual([
      "general",
      "undergraduate-project",
      "masters-dissertation",
      "phd-thesis",
      "literature-review",
      "seminar-paper",
      "term-paper",
      "research-proposal",
      "journal-article",
      "conference-paper",
      "grant-proposal",
      "technical-report",
      "case-study",
      "it-report",
      "capstone-project",
      "presentation",
      "institution-document",
    ]);
    for (const type of ["it-report", "presentation", ...MATERIALS_FIRST_WORK_TYPES]) expect(RESEARCH_WORK_TYPES).not.toContain(type);
  });

  it("maps values stored before the list existed", () => {
    expect(normaliseWorkType("research")).toBe("general");
    expect(normaliseWorkType("other")).toBe("general");
    expect(normaliseWorkType("background")).toBe("general");
    expect(normaliseWorkType("thesis")).toBe("masters-dissertation");
    expect(normaliseWorkType(null)).toBe("general");
    expect(normaliseWorkType("")).toBe("general");
    expect(normaliseWorkType("SIWES report")).toBe("it-report");
    expect(normaliseWorkType("item list")).toBe("general");
    expect(normaliseWorkType("PhD")).toBe("phd-thesis");
    expect(normaliseWorkType("Capstone")).toBe("capstone-project");
    expect(normaliseWorkType("case study report")).toBe("case-study");
    expect(normaliseWorkType("Technical report")).toBe("technical-report");
    expect(normaliseWorkType("conference paper")).toBe("conference-paper");
  });

  it("routes only an exact it-report or a SIWES / industrial-training value to the IT report", () => {
    expect(normaliseWorkType("it-report")).toBe("it-report");
    expect(normaliseWorkType("SIWES")).toBe("it-report");
    expect(normaliseWorkType("industrial training")).toBe("it-report");
    expect(normaliseWorkType("it-project")).not.toBe("it-report");
    expect(normaliseWorkType("IT project")).toBe("undergraduate-project");
    expect(normaliseWorkType("it-project")).toBe("undergraduate-project");
  });

  it("keeps guided projects guided and research projects in the research flow", () => {
    expect(resolveProjectType("general", "phd-thesis")).toBe("phd-thesis");
    expect(resolveProjectType("phd-thesis", "")).toBe("phd-thesis");
    expect(resolveProjectType("general", "it-report")).toBe("general");
    expect(resolveProjectType("it-report", "masters-dissertation")).toBe("it-report");
    expect(resolveProjectType("presentation", "general")).toBe("presentation");
    expect(resolveProjectType("case-study", "phd-thesis")).toBe("case-study");
    expect(resolveProjectType("general", "technical-report")).toBe("general");
  });

  it("routes home: research types search, guided types and materials-first types open a new project", () => {
    for (const type of RESEARCH_WORK_TYPES) expect(homeRouteFor(type)).toBe("search");
    expect(homeRouteFor("it-report")).toBe("guided");
    expect(homeRouteFor("presentation")).toBe("guided");
    for (const type of MATERIALS_FIRST_WORK_TYPES) {
      expect(homeRouteFor(type)).toBe("materials");
      expect(isMaterialsFirst(type)).toBe(true);
    }
    expect(isMaterialsFirst("journal-article")).toBe(false);
  });

  it("changes the home input for the guided types", () => {
    expect(homeInputFor("general")).toMatchObject({ required: true, minLength: 3 });
    expect(homeInputFor("it-report")).toMatchObject({
      placeholder: "Name of your training organisation (optional)",
      submit: "Start",
      required: false,
    });
    expect(homeInputFor("presentation")).toMatchObject({ placeholder: "Title of your presentation (optional)", submit: "Start", required: false });
    expect(homeInputFor("case-study")).toMatchObject({ placeholder: "Title of your document (optional)", submit: "Start", required: false });
  });

  it("creates a new guided project with a unique topic key and pre-filled details", () => {
    const it1 = guidedProjectFields("it-report", "  Dangote Cement  ");
    const it2 = guidedProjectFields("it-report", "Dangote Cement");
    expect(it1.title).toBe("IT report - Dangote Cement");
    expect(it1.projectType).toBe("it-report");
    expect(it1.briefJson).toMatchObject({ project_type: "it-report", training_organization: "Dangote Cement" });
    expect(it1.topicKey).not.toBe(it2.topicKey);
    expect(guidedProjectFields("it-report", "").title).toBe("IT report");
    const deck = guidedProjectFields("presentation", "Malaria in pregnancy");
    expect(deck.title).toBe("Malaria in pregnancy");
    expect(deck.briefJson).toMatchObject({ project_type: "presentation", title_or_topic: "Malaria in pregnancy" });
    expect(guidedProjectFields("presentation", "").title).toBe("Presentation");
    const report = guidedProjectFields("technical-report", "Solar pump for a school farm");
    expect(report.title).toBe("Solar pump for a school farm");
    expect(report.projectType).toBe("technical-report");
    expect(report.briefJson).toMatchObject({ project_type: "technical-report", title_or_topic: "Solar pump for a school farm" });
    expect(guidedProjectFields("capstone-project", "").title).toBe("Capstone project");
  });
});

describe("work type in prompts", () => {
  const context = buildContext({
    papers: [{ id: "p1", title: "A study", authors: [], year: 2020, venue: null, doi: null, landingUrl: null, isOpenAccess: false, oaPdfUrl: null, abstract: "Text." }],
    chunks: [{ paperId: "p1", chunkId: null, source: "abstract", index: 0, page: null, pageEnd: null, section: null, text: "Text.", tokenCount: 2 }],
    maxTokens: 2000,
  });

  it("adds level guidance for the writing tasks, and nothing for general research", () => {
    expect(buildWorkTypeBlock("phd-thesis", "lit-review")).toContain("Level: PhD thesis");
    expect(buildWorkTypeBlock("nd-project", "background")).toContain("ND (National Diploma)");
    expect(buildWorkTypeBlock("masters-dissertation", "qa")).toContain("The user is working on: Master's dissertation.");
    expect(buildWorkTypeBlock("journal-article", "paper-summary-basic")).toContain("journal article");
    expect(buildWorkTypeBlock("general", "lit-review")).toBe("");
    expect(buildWorkTypeBlock("phd-thesis", "it-report")).toBe("");
  });

  it("puts the block in the request after the task", () => {
    const prompt = buildPrompt("lit-review", { context, topic: "Malaria", workType: "undergraduate-project" });
    const last = prompt.messages[prompt.messages.length - 1].content;
    expect(last).toContain("<work_type>");
    expect(last).toContain("undergraduate final-year project");
    const plain = buildPrompt("lit-review", { context, topic: "Malaria", workType: "general" });
    expect(plain.messages[plain.messages.length - 1].content).not.toContain("<work_type>");
  });
});
