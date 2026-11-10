import { describe, expect, it } from "vitest";
import { abbreviationsOf } from "../abbreviations";
import { acknowledgementDraft, dedicationDraft, frontPagesFor } from "../front-pages";
import { insertOrganogramToken } from "@/lib/figures/organogram";

describe("front pages", () => {
  it("leaves every unknown name as a visible placeholder", () => {
    const text = acknowledgementDraft({});
    expect(text).toContain("[name of institution]");
    expect(text).toContain("[name of institutional supervisor]");
    expect(text).toContain("[name of company supervisor]");
    expect(dedicationDraft()).toContain("[parents' names]");
  });

  it("uses only the names the student gave", () => {
    const text = acknowledgementDraft({ institution: "Nnamdi Azikiwe University", supervisor: "Dr. A. Bello", training_organization: "Acme Ltd", company_supervisor: "Mr. C. Eze" });
    expect(text).toContain("Nnamdi Azikiwe University");
    expect(text).toContain("Dr. A. Bello");
    expect(text).toContain("Mr. C. Eze");
    expect(text).not.toContain("[name of company]");
  });

  it("prints the student's own wording, else the draft", () => {
    expect(frontPagesFor({ dedication_text: "To my mother.", acknowledgement_text: "" })).toMatchObject({ dedication: "To my mother.", acknowledgement: acknowledgementDraft({}) });
  });
});

describe("abbreviations", () => {
  it("lists only abbreviations the report defines", () => {
    const list = abbreviationsOf("The Students Industrial Work Experience Scheme (SIWES) began in 1973. The Industrial Training Fund (ITF) runs it. Nothing (XYZ) else.");
    expect(list).toEqual([
      { short: "ITF", full: "Industrial Training Fund" },
      { short: "SIWES", full: "Students Industrial Work Experience Scheme" },
    ]);
  });
  it("is empty without a definition", () => {
    expect(abbreviationsOf("No abbreviations here.")).toEqual([]);
  });
});

describe("organogram placement", () => {
  const md = "## Chapter 1: Introduction\n\nIntro.\n\n## Chapter 2: Profile of the Host Organisation\n\nProfile.\n\n### Organisational Structure\n\nStructure text.\n\n### Department of Attachment\n\nUnit.\n\n## Chapter 3: Activities\n\nWork.";
  it("goes at the end of the structure subsection in Chapter Two", () => {
    const out = insertOrganogramToken(md, "abc");
    expect(out.indexOf("[[figure:abc]]")).toBeGreaterThan(out.indexOf("Structure text."));
    expect(out.indexOf("[[figure:abc]]")).toBeLessThan(out.indexOf("### Department of Attachment"));
  });
  it("falls back to the end of Chapter Two", () => {
    const out = insertOrganogramToken("## Chapter 2: Profile\n\nText.\n\n## Chapter 3: Work\n\nMore.", "abc");
    expect(out.indexOf("[[figure:abc]]")).toBeLessThan(out.indexOf("## Chapter 3"));
  });
});
