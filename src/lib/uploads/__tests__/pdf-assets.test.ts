import { describe, expect, it } from "vitest";
import { figureCaptions, tableMarkdown, tablesOnPage, type TextItem } from "../pdf-assets";

const item = (str: string, x: number, y: number, width = 40): TextItem => ({ str, x, y, width, fontSize: 10 });
const row = (y: number, a: string, b: string, c: string) => [item(a, 50, y), item(b, 200, y), item(c, 350, y)];

describe("figureCaptions", () => {
  it("keeps the original caption, joined over wrapped lines", () => {
    const page = "Some body text.\nFigure 2. Mean enrolment by region between 2015 and 2020, showing the steady\ngrowth in the northern states.\n\nMore text.";
    expect(figureCaptions(page)).toEqual(["Mean enrolment by region between 2015 and 2020, showing the steady growth in the northern states."]);
  });
  it("finds nothing when the page has no caption", () => {
    expect(figureCaptions("Just text. See figure two in the appendix.")).toEqual([]);
  });
});

describe("tablesOnPage", () => {
  it("rebuilds a table under its caption", () => {
    const items = [item("Table 1. Enrolment by region", 50, 700, 200), ...row(680, "Region", "2015", "2020"), ...row(666, "North", "120", "180"), ...row(652, "South", "140", "150")];
    const [table] = tablesOnPage(3, items);
    expect(table.caption).toBe("Enrolment by region");
    expect(table.rows).toEqual([
      ["Region", "2015", "2020"],
      ["North", "120", "180"],
      ["South", "140", "150"],
    ]);
    expect(tableMarkdown(table.rows).split("\n")[1]).toBe("| --- | --- | --- |");
  });
  it("leaves out a table whose rows do not line up", () => {
    const items = [item("Table 2. Uneven", 50, 700, 80), ...row(680, "A", "1", "2"), item("B", 50, 666), item("5", 200, 666), ...row(652, "C", "3", "4")];
    expect(tablesOnPage(1, items)).toEqual([]);
  });
});
