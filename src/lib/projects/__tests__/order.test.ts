import { describe, expect, it } from "vitest";
import { arrangeProjects, compareProjects, type OrderableProject } from "../order";

const day = (n: number) => new Date(Date.UTC(2026, 9, n));

function project(id: string, updated: number, extra: Partial<OrderableProject> = {}): OrderableProject {
  return { id, pinnedAt: null, hiddenAt: null, updatedAt: day(updated), ...extra };
}

describe("project ordering", () => {
  const projects = [
    project("old", 1),
    project("newest", 9),
    project("pinned-early", 2, { pinnedAt: day(3) }),
    project("pinned-late", 3, { pinnedAt: day(5) }),
    project("hidden-a", 8, { hiddenAt: day(4) }),
    project("hidden-b", 7, { hiddenAt: day(6), pinnedAt: day(6) }),
  ];

  it("lists pinned projects first, most recently pinned on top, then by activity", () => {
    const { visible } = arrangeProjects(projects);
    expect(visible.map((p) => p.id)).toEqual(["pinned-late", "pinned-early", "newest", "old"]);
  });

  it("moves hidden projects (even pinned ones) to the hidden list, most recently hidden first", () => {
    const { visible, hidden } = arrangeProjects(projects);
    expect(visible.some((p) => p.hiddenAt)).toBe(false);
    expect(hidden.map((p) => p.id)).toEqual(["hidden-b", "hidden-a"]);
  });

  it("applies optimistic patches before ordering", () => {
    const { visible, hidden } = arrangeProjects(projects, [
      { id: "old", pinnedAt: day(10) },
      { id: "newest", hiddenAt: day(10) },
      { id: "pinned-late", pinnedAt: null },
      { id: "hidden-a", hiddenAt: null },
      { id: "pinned-early", deleted: true },
    ]);
    expect(visible.map((p) => p.id)).toEqual(["old", "hidden-a", "pinned-late"]);
    expect(hidden.map((p) => p.id)).toEqual(["newest", "hidden-b"]);
  });

  it("does not mutate the input", () => {
    const input = [project("a", 1), project("b", 2, { pinnedAt: day(2) })];
    const copy = structuredClone(input);
    arrangeProjects(input, [{ id: "a", hiddenAt: day(3) }]);
    expect(input).toEqual(copy);
  });

  it("compares by activity when neither is pinned", () => {
    expect(compareProjects(project("a", 1), project("b", 2))).toBeGreaterThan(0);
    expect(compareProjects(project("a", 1, { pinnedAt: day(1) }), project("b", 2))).toBeLessThan(0);
  });
});
