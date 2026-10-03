import { describe, expect, it } from "vitest";
import { emptyBrief } from "@/lib/brief/schema";
import { AUTO_PAPER_COUNT, itReportPaperQuery } from "../paper-query";

describe("IT report background paper query", () => {
  it("builds a short query from the field, unit, tasks and organisation", () => {
    const query = itReportPaperQuery({
      ...emptyBrief(),
      programme: "Computer Science",
      unit: "Network operations unit",
      tasks_or_activities: "I assisted with network cabling, router configuration and server maintenance daily.",
      training_organization: "MTN Nigeria Ltd",
    });
    expect(query.split(" ").slice(0, 5)).toEqual(["computer", "science", "network", "operations", "cabling"]);
    expect(query.split(" ").length).toBeLessThanOrEqual(8);
    expect(query).not.toMatch(/\b(unit|assisted|ltd|nigeria|daily|and|with)\b/);
  });

  it("falls back to the department and ignores repeated words", () => {
    const query = itReportPaperQuery({ ...emptyBrief(), department: "Electrical Engineering", unit: "Electrical maintenance" });
    expect(query).toBe("electrical engineering maintenance");
  });

  it("is empty when the brief gives nothing to search for", () => {
    expect(itReportPaperQuery(null)).toBe("");
    expect(itReportPaperQuery(emptyBrief())).toBe("");
    expect(itReportPaperQuery({ ...emptyBrief(), training_organization: "ABC Ltd" })).toBe("abc");
  });

  it("asks for about five papers", () => {
    expect(AUTO_PAPER_COUNT).toBe(5);
  });
});
