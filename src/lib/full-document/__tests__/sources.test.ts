import { describe, expect, it } from "vitest";
import { MATERIALS_COPY } from "@/lib/copy/materials";
import { materialsProblem } from "@/lib/projects/materials";
import { sourceMinimum } from "../types";

describe("source minimum", () => {
  it("keeps the degree minimums and needs one source for materials-first documents", () => {
    expect(sourceMinimum("full-dissertation", "masters-dissertation")).toBe(15);
    expect(sourceMinimum("full-thesis", "phd-thesis")).toBe(25);
    expect(sourceMinimum("full-paper", "journal-article")).toBe(3);
    expect(sourceMinimum("full-paper")).toBe(3);
    for (const type of ["technical-report", "case-study", "institution-document"]) expect(sourceMinimum("full-paper", type)).toBe(1);
    expect(sourceMinimum("full-project", "capstone-project")).toBe(1);
  });
});

describe("materials page", () => {
  it("needs a ready file or a description before papers or writing", () => {
    expect(materialsProblem({ readyFiles: 0, processingFiles: 0, description: " " })).toBe(MATERIALS_COPY.needMaterials);
    expect(materialsProblem({ readyFiles: 0, processingFiles: 1, description: "" })).toBe(MATERIALS_COPY.stillPreparing);
    expect(materialsProblem({ readyFiles: 1, processingFiles: 0, description: "" })).toBeNull();
    expect(materialsProblem({ readyFiles: 0, processingFiles: 0, description: "My case notes" })).toBeNull();
  });
});
