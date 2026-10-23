import { describe, expect, it } from "vitest";
import { resolveLayout } from "@/lib/templates/layout";
import {
  appliesTo,
  chapterCount,
  chapterTask,
  nextStep,
  planSegments,
  planShares,
  previewKeys,
  previewPrice,
  requiredUploads,
  sectionBatches,
  type SegmentState,
} from "../plan";

const templateFor = (workType: string) => resolveLayout({ kind: "full-document", workType }).template;
const plan = (workType: string, studyType: "quantitative" | "qualitative" | "mixed" = "quantitative", lengthScale?: number) =>
  planSegments(templateFor(workType), { workType, studyType, lengthScale });

describe("planning a full document", () => {
  it("plans an undergraduate project: prelims, five chapters, abstract, consistency", () => {
    const segments = plan("undergraduate-project");
    expect(segments.map((s) => s.key)).toEqual(["prelims", "ch1", "ch2", "ch3", "ch4", "ch5", "abstract", "consistency"]);
    expect(segments.map((s) => s.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    const [, ch1, ch2, ch3, ch4, ch5] = segments;
    expect([ch1.kind, ch2.kind, ch3.kind, ch4.kind, ch5.kind]).toEqual(["write", "write", "write", "write", "write"]);
    expect(ch1.task).toBe("full-chapter");
    expect(ch2.task).toBe("full-chapter");
    expect(ch3.task).toBe("full-chapter-sonnet");
    expect(ch5.task).toBe("full-chapter-sonnet");
    // Methodology and Results take an optional upload; without one they are written and labelled.
    expect(ch3.upload?.blocking).toBe(false);
    expect(ch3.aiLabel).toBe("Planned method, no data collected");
    expect(ch4.aiLabel).toBe("Illustrative, not your data");
    expect(requiredUploads(segments)).toEqual([]);
  });

  it("writes every chapter of a higher degree with the strongest route", () => {
    const masters = plan("masters-dissertation");
    expect(masters.filter((s) => s.role === "chapter" && s.kind === "write").every((s) => s.task === "full-chapter")).toBe(true);
    const phd = plan("phd-thesis");
    const ch5 = phd.find((s) => s.key === "ch5")!;
    // PhD Chapter Five may be uploaded or written: written unless the student attaches a file.
    expect(ch5.kind).toBe("write");
    expect(ch5.upload?.blocking).toBe(false);
    expect(chapterTask("phd-thesis", 5)).toBe("full-chapter");
  });

  it("writes a proposal's planned method rather than asking for it", () => {
    const proposal = plan("research-proposal");
    expect(proposal.filter((s) => s.kind === "fit_upload")).toEqual([]);
    expect(proposal.at(-1)?.key).toBe("consistency");
  });

  it("writes a short paper's sections on the faster route", () => {
    const paper = plan("journal-article");
    expect(paper.filter((s) => s.role === "chapter").every((s) => s.task === "full-chapter-sonnet" || s.task === "full-fit-upload")).toBe(true);
    expect(paper.at(-1)?.key).toBe("consistency");
  });

  it("keeps only the sections that apply to the study type (mixed takes both)", () => {
    expect(appliesTo({ applies_when: { study_type: ["quantitative"] } }, "quantitative")).toBe(true);
    expect(appliesTo({ applies_when: { study_type: ["quantitative"] } }, "qualitative")).toBe(false);
    expect(appliesTo({ applies_when: { study_type: ["qualitative"] } }, "mixed")).toBe(true);
    expect(appliesTo({}, "qualitative")).toBe(true);
  });

  it("scales word ranges for test runs but splits coins by the template's ranges", () => {
    const full = plan("undergraduate-project");
    const small = plan("undergraduate-project", "quantitative", 0.2);
    const ch1Full = full.find((s) => s.key === "ch1")!;
    const ch1Small = small.find((s) => s.key === "ch1")!;
    expect(ch1Small.wordRange![1]).toBeLessThan(ch1Full.wordRange![1]);
    expect(ch1Small.templateWordRange).toEqual(ch1Full.templateWordRange);
    const shares = planShares("full-project", full, 1000);
    expect([...shares.values()].reduce((a, b) => a + b, 0)).toBe(1000);
    expect(planShares("full-project", small, 1000)).toEqual(shares);
  });

  it("splits a long chapter into section batches that keep the order", () => {
    const sections = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, title: `S${i}`, requirement: "required" as const, children: [], wordRange: [2000, 3000] as [number, number] }));
    const batches = sectionBatches({ sections, wordRange: [12000, 18000] }, 6000);
    expect(batches.length).toBe(3);
    expect(batches.flatMap((b) => b.sections.map((s) => s.id))).toEqual(sections.map((s) => s.id));
    expect(sectionBatches({ sections, wordRange: [3000, 5000] }, 6000)).toHaveLength(1);
  });
});

describe("what runs next", () => {
  const seg = (key: string, order: number, status: string, kind = "write", uploadReady = false): SegmentState => ({ key, order, kind, status, uploadReady });

  it("runs segments strictly in order", () => {
    expect(nextStep([seg("ch1", 1, "queued"), seg("prelims", 0, "complete")])).toEqual({ type: "run", key: "ch1" });
    expect(nextStep([seg("prelims", 0, "complete"), seg("ch1", 1, "complete")])).toEqual({ type: "done" });
  });

  it("waits for an upload, and everything after it waits too", () => {
    const segments = [seg("ch2", 2, "complete"), seg("ch3", 3, "queued", "fit_upload"), seg("ch4", 4, "queued", "fit_upload", true), seg("ch5", 5, "queued")];
    expect(nextStep(segments)).toEqual({ type: "wait", status: "awaiting_upload", key: "ch3" });
    segments[1] = seg("ch3", 3, "awaiting_upload", "fit_upload", true);
    expect(nextStep(segments)).toEqual({ type: "run", key: "ch3" });
    segments[1] = seg("ch3", 3, "complete", "fit_upload", true);
    segments[2] = seg("ch4", 4, "queued", "fit_upload", false);
    // Chapter Five waits for both uploaded chapters.
    expect(nextStep(segments)).toEqual({ type: "wait", status: "awaiting_upload", key: "ch4" });
  });

  it("holds the rest back while a chapter waits for approval, is writing, or failed", () => {
    expect(nextStep([seg("ch1", 1, "awaiting_approval"), seg("ch2", 2, "queued")])).toEqual({ type: "wait", status: "awaiting_approval", key: "ch1" });
    expect(nextStep([seg("ch1", 1, "writing"), seg("ch2", 2, "queued")])).toEqual({ type: "busy", key: "ch1" });
    expect(nextStep([seg("ch1", 1, "failed"), seg("ch2", 2, "queued")])).toEqual({ type: "failed", key: "ch1" });
  });

  it("stops at the first locked segment once everything before it is finished (a preview)", () => {
    expect(nextStep([seg("prelims", 0, "complete"), seg("ch1", 1, "queued"), seg("ch2", 2, "locked")])).toEqual({ type: "run", key: "ch1" });
    expect(nextStep([seg("prelims", 0, "complete"), seg("ch1", 1, "complete"), seg("ch2", 2, "locked")])).toEqual({ type: "preview", key: "ch2" });
  });
});

describe("Free-plan previews", () => {
  it("writes the preliminary pages and the first chapter", () => {
    expect([...previewKeys(plan("undergraduate-project"))]).toEqual(["prelims", "ch1"]);
    const paper = plan("seminar-paper");
    const keys = previewKeys(paper);
    expect(keys.has(paper.find((s) => s.role === "chapter")!.key)).toBe(true);
    expect(keys.has("abstract")).toBe(false);
    expect(keys.has("consistency")).toBe(false);
  });

  it("prices a preview at exactly the shares of its segments, so an upgrade holds the rest", () => {
    const segments = plan("undergraduate-project");
    const shares = planShares("full-project", segments, 180);
    expect(previewPrice("full-project", segments, 180)).toBe((shares.get("prelims") ?? 0) + (shares.get("ch1") ?? 0));
    expect(previewPrice("full-project", segments, 180)).toBeLessThanOrEqual(60);
  });

  it("writes the first chapters a paid student chooses, priced at their shares", () => {
    const segments = plan("undergraduate-project");
    expect(chapterCount(segments)).toBe(5);
    expect([...previewKeys(segments, 3)]).toEqual(["prelims", "ch1", "ch2", "ch3"]);
    expect([...previewKeys(segments, 0)]).toEqual(["prelims", "ch1"]);
    const shares = planShares("full-project", segments, 1800);
    const three = ["prelims", "ch1", "ch2", "ch3"].reduce((sum, key) => sum + (shares.get(key) ?? 0), 0);
    expect(previewPrice("full-project", segments, 1800, 3)).toBe(three);
    expect(previewPrice("full-project", segments, 1800, 3)).toBeLessThan(1800);
    expect(previewPrice("full-project", segments, 1800, 3)).toBeGreaterThan(previewPrice("full-project", segments, 1800, 1));
  });
});
