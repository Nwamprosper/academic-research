import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyDescription, describedFilters } from "../describe-filters";
import { EMPTY_FILTERS } from "../filters";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 9));
});
afterEach(() => vi.useRealTimers());

describe("describedFilters", () => {
  it("reads a combined description", () => {
    const f = describedFilters("Open-access systematic reviews from Ghana and Lagos State since 2018, in French, most cited");
    expect(f.openAccessOnly).toBe(true);
    expect(f.types).toEqual(["review"]);
    expect(f.countries).toEqual(["GH"]);
    expect(f.nigeriaStates).toEqual(["Lagos"]);
    expect(f.yearFrom).toBe(2018);
    expect(f.yearTo).toBeNull();
    expect(f.languages).toEqual(["fr"]);
    expect(f.sort).toBe("most-cited");
  });

  it("reads year ranges, before/after and recent periods", () => {
    expect(describedFilters("between 2010 and 2015")).toMatchObject({ yearFrom: 2010, yearTo: 2015 });
    expect(describedFilters("2020-2016")).toMatchObject({ yearFrom: 2016, yearTo: 2020 });
    expect(describedFilters("after 2019")).toMatchObject({ yearFrom: 2020, yearTo: null });
    expect(describedFilters("before 2000")).toMatchObject({ yearFrom: null, yearTo: 1999 });
    expect(describedFilters("last five years")).toMatchObject({ yearFrom: 2022, yearTo: null });
    expect(describedFilters("past 10 years")).toMatchObject({ yearFrom: 2017 });
    expect(describedFilters("published this year")).toMatchObject({ yearFrom: 2026 });
    expect(describedFilters("in 2021")).toMatchObject({ yearFrom: 2021, yearTo: 2021 });
    expect(describedFilters("since 1200").yearFrom).toBeNull();
  });

  it("reads citation minimums", () => {
    expect(describedFilters("at least 50 citations").minCitations).toBe(50);
    expect(describedFilters("more than 100 citations").minCitations).toBe(101);
    expect(describedFilters("cited 20 times").minCitations).toBe(20);
    expect(describedFilters("10+ citations").minCitations).toBe(10);
  });

  it("reads countries by name, alias, demonym and abbreviation, longest names first", () => {
    expect(describedFilters("studies from the Democratic Republic of the Congo").countries).toEqual(["CD"]);
    expect(describedFilters("Kenyan and South African authors").countries.sort()).toEqual(["KE", "ZA"]);
    expect(describedFilters("South African authors").continents).toEqual([]);
    expect(describedFilters("research in the USA and UK").countries.sort()).toEqual(["GB", "US"]);
    expect(describedFilters("tell us about it").countries).toEqual([]);
    expect(describedFilters("Papua New Guinea").countries).toEqual(["PG"]);
  });

  it("needs 'State' for Nigerian states that are also ordinary words or a country", () => {
    expect(describedFilters("Niger Delta oil spills").nigeriaStates).toEqual([]);
    expect(describedFilters("Niger State and Delta State").nigeriaStates.sort()).toEqual(["Delta", "Niger"]);
    expect(describedFilters("Niger State").countries).toEqual([]);
    expect(describedFilters("Kano and Enugu").nigeriaStates.sort()).toEqual(["Enugu", "Kano"]);
    expect(describedFilters("Abuja").nigeriaStates).toEqual(["FCT"]);
  });

  it("reads Nigerian zones only when Nigeria is mentioned", () => {
    expect(describedFilters("south-west Nigeria").nigeriaZones).toEqual(["south-west"]);
    expect(describedFilters("north central geopolitical zone").nigeriaZones).toEqual(["north-central"]);
    expect(describedFilters("south-west England").nigeriaZones).toEqual([]);
  });

  it("reads continents, document types and subject areas", () => {
    const f = describedFilters("theses and conference papers on public health in Latin America and Europe");
    expect(f.continents.sort()).toEqual(["europe", "south_america"]);
    expect(f.types.sort()).toEqual(["conference-paper", "dissertation"]);
    expect(f.fields).toEqual(["36"]);
  });

  it("finds nothing in a description without filters", () => {
    expect(describedFilters("the effect of mobile money on savings")).toEqual(EMPTY_FILTERS);
  });
});

describe("applyDescription", () => {
  it("merges lists, replaces single values and names what was understood", () => {
    const current = { ...EMPTY_FILTERS, countries: ["KE"], yearFrom: 2000, minCitations: 5 };
    const { filters, understood } = applyDescription(current, "Ghana since 2015, open access");
    expect(filters.countries).toEqual(["KE", "GH"]);
    expect(filters.yearFrom).toBe(2015);
    expect(filters.minCitations).toBe(5);
    expect(filters.openAccessOnly).toBe(true);
    expect(understood).toEqual(["From 2015", "Ghana", "Open access only"]);
  });

  it("keeps the current filters when nothing is recognised", () => {
    const current = { ...EMPTY_FILTERS, sort: "newest" as const, yearFrom: 2010 };
    const { filters, understood } = applyDescription(current, "something vague");
    expect(understood).toEqual([]);
    expect(filters).toEqual(current);
  });
});
