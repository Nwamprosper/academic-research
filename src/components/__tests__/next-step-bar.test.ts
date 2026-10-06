import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NEXT_STEP_COPY } from "@/lib/copy";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { hasEnoughSources, MIN_SOURCES } from "@/lib/generation/types";
import { closesOnKey, closesOnPointer } from "../panel-dismiss";

const source = (name: string) => readFileSync(`src/components/${name}.tsx`, "utf8");

describe("next-step bar options", () => {
  it("offers exactly the three writing options", () => {
    expect(NEXT_STEP_COPY.options).toEqual([
      { id: "lit-review", label: "Write a literature review" },
      { id: "background", label: "Write the background of the study" },
      { id: "summary", label: "Summarise the selected papers" },
    ]);
    expect(NEXT_STEP_COPY).not.toHaveProperty("replies");
    expect(NEXT_STEP_COPY.instructionsToggle).toBe("Optional instructions");
  });

  it("adds the full document option only when the project offers one", () => {
    const bar = source("next-step-bar");
    expect(bar).toMatch(/\{data\.fullDocument && \(\s*<FullDocumentCard\s+offer=\{data\.fullDocument\}/);
    expect(bar).toMatch(/offer\.upgrade/);
    expect(FULL_DOCUMENT_COPY.option("project")).toBe("Write full project");
    expect(FULL_DOCUMENT_COPY.option("thesis")).toBe("Write full thesis");
    expect(FULL_DOCUMENT_COPY.optionUpgrade).toBe("Included in every package");
    expect(FULL_DOCUMENT_COPY.optionPrice(1200)).toBe("1,200 coins");
  });

  it("no longer offers saving for later or the IT report", () => {
    const bar = source("next-step-bar");
    expect(bar).not.toMatch(/Save and continue later|IT_REPORT_COPY|it-report|pickItReport/);
    expect(source("project-workspace")).not.toMatch(/ItReportAction/);
  });

  it("is a Step 2 panel below the results, not a floating bar", () => {
    const bar = source("next-step-bar");
    expect(bar).toMatch(/"step2-title"/);
    expect(bar).toMatch(/aria-labelledby=\{titleId\}/);
    expect(bar).not.toMatch(/onOpenPicks/);
    expect(NEXT_STEP_COPY.step2Title(3)).toBe("Step 2: choose what to create with your 3 sources");
    expect(NEXT_STEP_COPY.needs(3)).toBe("needs 3+ sources");
    const workspace = source("project-workspace");
    expect(workspace.indexOf("<NextStepBar")).toBeGreaterThan(workspace.indexOf("</aside>"));
  });

  it("tells the user that files are used with the selected papers", () => {
    expect(UPLOADS_COPY.addDialogBody).toContain("Your files are used together with your selected papers when writing.");
  });
});

describe("optional instructions area", () => {
  it("closes with Escape only while open", () => {
    expect(closesOnKey(true, "Escape")).toBe(true);
    expect(closesOnKey(true, "Enter")).toBe(false);
    expect(closesOnKey(false, "Escape")).toBe(false);
  });

  it("closes on a press outside the bar on wide screens, never inside it or inside a dialog", () => {
    const base = { open: true, wide: true, insidePanel: false, insideToggle: false, insideDialog: false };
    expect(closesOnPointer(base)).toBe(true);
    expect(closesOnPointer({ ...base, insidePanel: true })).toBe(false);
    expect(closesOnPointer({ ...base, insideToggle: true })).toBe(false);
    expect(closesOnPointer({ ...base, insideDialog: true })).toBe(false);
    expect(closesOnPointer({ ...base, wide: false })).toBe(false);
    expect(closesOnPointer({ ...base, open: false })).toBe(false);
  });

  it("has a labelled close button in the inline area and the mobile sheet", () => {
    expect(NEXT_STEP_COPY.instructionsClose).toBe("Close");
    const bar = source("next-step-bar");
    expect(bar).toContain("aria-label={NEXT_STEP_COPY.instructionsClose}");
    expect(bar.match(/<CloseButton onClick=/g)).toHaveLength(2);
  });
});

describe("source minimums count ready uploads", () => {
  it("adds ready files to the selected papers", () => {
    expect(MIN_SOURCES["lit-review"]).toBe(3);
    expect(hasEnoughSources("lit-review", 1, 2)).toBe(true);
    expect(hasEnoughSources("lit-review", 2, 0)).toBe(false);
    expect(hasEnoughSources("summary", 0, 1)).toBe(true);
    expect(hasEnoughSources("qa", 0, 1)).toBe(true);
    expect(hasEnoughSources("background", 0, 0)).toBe(false);
    expect(hasEnoughSources("it-report", 0, 0)).toBe(true);
  });

  it("mentions files in the shortfall message", () => {
    expect(NEXT_STEP_COPY.tooFew(3, 2, "Literature review")).toContain("selected papers and your ready files together");
  });
});

describe("filters live on the results page", () => {
  it("home has no filters", () => {
    const home = source("home-search");
    expect(home).not.toMatch(/FiltersDropdown|search-filters|ActiveFilterChips|name="filters"/);
  });

  it("the results toolbar holds the filters and re-runs the search", () => {
    const toolbar = source("project-toolbar");
    expect(toolbar).toMatch(/export function ResultsToolbar/);
    expect(toolbar).toMatch(/refineSearchAction/);
    expect(toolbar).toMatch(/sticky/);
    expect(source("project-workspace")).toMatch(/<ResultsToolbar/);
    expect(source("project-view")).not.toMatch(/ProjectActiveFilters|filters=\{filters\}\s*\/>\s*<\/header>/);
  });
});
