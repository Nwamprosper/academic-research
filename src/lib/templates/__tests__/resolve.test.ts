import { describe, expect, it } from "vitest";
import { buildChain, deepMerge, resolveTemplate, TemplateChainError, type ResolveIssue } from "../resolve";
import { libraryTemplate, NG_FORMATTING } from "../library";
import type { StructureOp, Template } from "../schema";

const root: Template = libraryTemplate("general_academic.project")!;

function child(id: string, parent: string, over: Partial<Template> = {}): Template {
  return { template_id: id, version: { label: "t", effective_year: 2026 }, layer: "department", scope: {}, extends: parent, status: "validated", ...over };
}

function withOps(ops: StructureOp[]) {
  const issues: ResolveIssue[] = [];
  const resolved = resolveTemplate([root, child("dept", root.template_id, { structure: { ops } })], { onIssue: (i) => issues.push(i) });
  return { resolved, issues };
}

const frontIds = (t: ReturnType<typeof resolveTemplate>) => t.structure.front_matter.map((f) => f.id);
const chapter = (t: ReturnType<typeof resolveTemplate>, id: string) => t.structure.body.find((c) => c.id === id)!;

describe("deepMerge", () => {
  it("merges objects field by field, replaces arrays and keeps the parent for undefined", () => {
    const base = { a: { b: 1, c: 2 }, list: [1, 2, 3], keep: "x", nil: "y" };
    expect(deepMerge(base, { a: { c: 5 }, list: [9], keep: undefined, nil: null })).toEqual({ a: { b: 1, c: 5 }, list: [9], keep: "x", nil: null });
    expect(base.a.c).toBe(2);
  });
});

describe("structure ops", () => {
  it("adds a section after a sibling and a front page at an index", () => {
    const { resolved, issues } = withOps([
      { op: "add", zone: "body", parent_id: "ch3", position: { after_id: "ch3-design" }, value: { id: "ch3-sysdesign", title: "System Design" } },
      { op: "add", zone: "front_matter", position: { index: 1 }, value: { id: "approval_page", type: "approval_page", requirement: "required" } },
      { op: "add", zone: "back_matter", value: { id: "index", type: "index", requirement: "optional" } },
    ]);
    expect(issues).toEqual([]);
    expect(chapter(resolved, "ch3").sections.map((s) => s.id).slice(0, 2)).toEqual(["ch3-design", "ch3-sysdesign"]);
    expect(frontIds(resolved)[1]).toBe("approval_page");
    expect(resolved.structure.back_matter.at(-1)?.id).toBe("index");
  });

  it("adds a nested sub-section under a section", () => {
    const { resolved, issues } = withOps([{ op: "add", zone: "body", parent_id: "ch2-empirical", value: { id: "ch2-empirical-local", title: "Studies in Nigeria" } }]);
    expect(issues).toEqual([]);
    expect(chapter(resolved, "ch2").sections.find((s) => s.id === "ch2-empirical")?.children?.[0].id).toBe("ch2-empirical-local");
  });

  it("removes front pages, chapters and sections", () => {
    const { resolved } = withOps([
      { op: "remove", target_id: "dedication" },
      { op: "remove", target_id: "ch1-limitations" },
      { op: "remove", target_id: "ch5" },
    ]);
    expect(frontIds(resolved)).not.toContain("dedication");
    expect(chapter(resolved, "ch1").sections.map((s) => s.id)).not.toContain("ch1-limitations");
    expect(resolved.structure.body.map((c) => c.id)).toEqual(["ch1", "ch2", "ch3", "ch4"]);
  });

  it("replaces a chapter, keeping its id", () => {
    const { resolved, issues } = withOps([
      { op: "replace", target_id: "ch4", value: { title: "System Implementation and Results", sections: [{ id: "ch4-env", title: "Development Environment" }] } },
    ]);
    expect(issues).toEqual([]);
    expect(chapter(resolved, "ch4")).toMatchObject({ id: "ch4", title: "System Implementation and Results", sections: [{ id: "ch4-env" }] });
  });

  it("moves items within and between containers", () => {
    const { resolved, issues } = withOps([
      { op: "move", target_id: "abstract", position: { after_id: "title_page" } },
      { op: "move", target_id: "ch1-terms", zone: "body", parent_id: "ch2", position: { index: 0 } },
      { op: "move", target_id: "ch1-scope", position: { before_id: "ch1-background" } },
    ]);
    expect(issues).toEqual([]);
    expect(frontIds(resolved).slice(0, 2)).toEqual(["title_page", "abstract"]);
    expect(chapter(resolved, "ch2").sections[0].id).toBe("ch1-terms");
    expect(chapter(resolved, "ch1").sections[0].id).toBe("ch1-scope");
  });

  it("sets requirement and content source", () => {
    const { resolved } = withOps([
      { op: "set_requirement", target_id: "ch1-hypotheses", requirement: "optional" },
      { op: "set_content_source", target_id: "ch3", content_source: "user_upload", upload_request: { prompt: "Please upload your Chapter Three.", blocking: true } },
      { op: "set_content_source", target_id: "ch4", content_source: "ai_generated" },
    ]);
    expect(chapter(resolved, "ch1").sections.find((s) => s.id === "ch1-hypotheses")?.requirement).toBe("optional");
    expect(chapter(resolved, "ch3")).toMatchObject({ content_source: "user_upload", upload_request: { blocking: true } });
    expect(chapter(resolved, "ch4").content_source).toBe("ai_generated");
  });

  it("skips invalid ops safely, reports them, and leaves the structure intact", () => {
    const before = resolveTemplate([root]);
    const { resolved, issues } = withOps([
      { op: "remove", target_id: "missing" },
      { op: "add", zone: "front_matter", value: { id: "dedication", type: "dedication", requirement: "common" } },
      { op: "add", zone: "body", value: { id: "ch9", title: "No sections array" } },
      { op: "add", zone: "front_matter", parent_id: "title_page", value: { id: "x", type: "custom", requirement: "optional" } },
      { op: "add", zone: "body", parent_id: "ch1", position: { after_id: "ch2-gap" }, value: { id: "ch1-new", title: "New" } },
      { op: "move", target_id: "ch1", zone: "body", parent_id: "ch1-background" },
      { op: "move", target_id: "ch2", zone: "body", parent_id: "ch3" },
      { op: "move", target_id: "dedication", zone: "body" },
      { op: "set_content_source", target_id: "abstract", content_source: "user_upload" },
      { op: "replace", target_id: "ch2", value: { title: "Clash", sections: [{ id: "ch3-design", title: "Duplicate id" }] } },
    ]);
    expect(issues.map((i) => i.opIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(issues.every((i) => i.templateId === "dept" && i.message.length > 0)).toBe(true);
    expect(resolved.structure).toEqual(before.structure);
  });

  it("returns a resolved template with no ops left", () => {
    const { resolved } = withOps([{ op: "remove", target_id: "dedication" }]);
    expect(resolved.structure).not.toHaveProperty("ops");
    expect(Object.keys(resolved.structure).sort()).toEqual(["back_matter", "body", "front_matter"]);
  });
});

describe("formatting and priority", () => {
  it("lets later layers win field by field", () => {
    const country = child("ng", root.template_id, { layer: "country", formatting: NG_FORMATTING });
    const dept = child("dept", "ng", { formatting: { spacing: { line_spacing: 2 }, page: { margins_cm: { left: 4 } } } });
    const user = child("user", "dept", { layer: "user_instruction", formatting: { typography: { body_size_pt: 11 } } });
    const t = resolveTemplate([root, country, dept, user]);
    expect(t.formatting.spacing.line_spacing).toBe(2);
    expect(t.formatting.spacing.reference_line_spacing).toBe(1.5);
    expect(t.formatting.page.margins_cm).toEqual({ top: 2.54, right: 2.54, bottom: 2.54, left: 4, binding_extra_left: 0 });
    expect(t.formatting.typography.body_size_pt).toBe(11);
    expect(t.formatting.typography.alignment).toBe("justified");
    expect(t.chain).toEqual([root.template_id, "ng", "dept", "user"]);
    expect(t.layer).toBe("user_instruction");
  });

  it("replaces title page blocks as a whole", () => {
    const t = resolveTemplate([root, child("dept", root.template_id, { formatting: { title_page: { blocks: [{ field: "title" }, { field: "institution" }] } } })]);
    expect(t.formatting.title_page.blocks.map((b) => b.field)).toEqual(["title", "institution"]);
  });

  it("rejects a lower layer above a higher one", () => {
    const user = child("user", root.template_id, { layer: "user_instruction" });
    const dept = child("dept", "user", { layer: "department" });
    expect(() => resolveTemplate([root, user, dept])).toThrow(TemplateChainError);
  });
});

describe("chains", () => {
  const lookup = (templates: Template[]) => (id: string) => templates.find((t) => t.template_id === id);

  it("builds root-first chains", () => {
    const a = child("a", root.template_id);
    expect(buildChain("a", lookup([root, a])).map((t) => t.template_id)).toEqual([root.template_id, "a"]);
  });

  it("guards against cycles and missing parents", () => {
    const a = child("a", "b");
    const b = child("b", "a");
    expect(() => buildChain("a", lookup([a, b]))).toThrow(/Cycle/);
    expect(() => buildChain("a", lookup([a]))).toThrow(/Missing template "b"/);
    expect(() => resolveTemplate([a])).toThrow(/Missing parent/);
    expect(() => resolveTemplate([root, child("x", "elsewhere")])).toThrow(/does not extend/);
    expect(() => resolveTemplate([root, child("dup", root.template_id), { ...child("dup", "dup") }])).toThrow(/Cycle/);
    expect(() => resolveTemplate([])).toThrow(TemplateChainError);
  });

  it("refuses a chain whose root formatting is incomplete", () => {
    const bare: Template = { ...root, template_id: "bare", formatting: { page: { size: "A4" } } };
    expect(() => resolveTemplate([bare])).toThrow(/incomplete/);
  });
});
