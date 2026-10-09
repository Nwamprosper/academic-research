import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ openAlexFetch: vi.fn() }));
vi.mock("../openalex-fetch", () => ({ openAlexFetch: mocks.openAlexFetch }));

import { filterChips, parseFilters, parseRegionKey, regionKey } from "../filters";
import { inPlace, placeKey, resolvePlaceInstitutions } from "../regions";

const institutions: Record<string, { id: string; works_count: number; geo: { region?: string; city?: string } }[]> = {
  NG: [
    { id: "https://openalex.org/I1", works_count: 900, geo: { region: "Lagos State", city: "Lagos" } },
    { id: "https://openalex.org/I2", works_count: 500, geo: { city: "Nsukka" } },
  ],
  GH: [
    { id: "https://openalex.org/I3", works_count: 700, geo: { region: "Ashanti Region", city: "Kumasi" } },
    { id: "https://openalex.org/I4", works_count: 800, geo: { region: "Greater Accra Region", city: "Accra" } },
  ],
  CI: [{ id: "https://openalex.org/I5", works_count: 100, geo: { region: "Abidjan", city: "Abidjan" } }],
};

beforeEach(() => {
  mocks.openAlexFetch.mockReset();
  mocks.openAlexFetch.mockImplementation(async (url: string) => {
    const country = /country_code%3A([A-Z]{2})/.exec(url)?.[1] ?? "";
    return new Response(JSON.stringify({ results: institutions[country] ?? [] }));
  });
});

describe("region keys", () => {
  it("normalises and validates region keys, refusing Nigeria (it has states)", () => {
    expect(regionKey("gh", ' Ashanti,  "Region" ')).toBe("GH:Ashanti Region");
    expect(parseRegionKey("GH:Ashanti")).toEqual({ country: "GH", name: "Ashanti" });
    expect(parseRegionKey("NG:Lagos")).toBeNull();
    expect(parseRegionKey("XX:Somewhere")).toBeNull();
    expect(parseRegionKey("GH:")).toBeNull();
    expect(parseRegionKey(`GH:${"a".repeat(61)}`)).toBeNull();
  });

  it("drops invalid and duplicate regions from stored filters and labels the chips", () => {
    const f = parseFilters({ regions: ["GH:Ashanti", "gh:Ashanti", "NG:Lagos", "Nairobi", "KE:Nairobi"] });
    expect(f.regions).toEqual(["GH:Ashanti", "KE:Nairobi"]);
    expect(filterChips(f).map((c) => c.label)).toEqual(["Ashanti, Ghana", "Nairobi, Kenya"]);
  });
});

describe("place matching", () => {
  it("ignores case, accents and words such as Region or Province", () => {
    expect(placeKey("Ashanti Region")).toBe("ashanti");
    expect(placeKey("Région de Dakar")).toBe("region de dakar");
    expect(placeKey("Province of Québec")).toBe("quebec");
    expect(placeKey("Western Cape")).toBe("western cape");
    expect(placeKey(null)).toBe("");
  });

  it("matches the institution's region or city", () => {
    expect(inPlace({ region: "Ashanti Region", city: "Kumasi" }, "ashanti")).toBe(true);
    expect(inPlace({ region: "Ashanti Region", city: "Kumasi" }, "Kumasi")).toBe(true);
    expect(inPlace({ region: "Ashanti Region", city: "Kumasi" }, "Accra")).toBe(false);
    expect(inPlace({}, "")).toBe(false);
  });
});

describe("resolvePlaceInstitutions", () => {
  it("merges Nigerian states with regions elsewhere, most published first", async () => {
    const result = await resolvePlaceInstitutions(["Lagos", "Enugu"], [
      { country: "GH", name: "Ashanti" },
      { country: "GH", name: "Accra" },
    ]);
    expect(result).toEqual({ ids: ["I1", "I4", "I3", "I2"], matched: 4 });
    expect(mocks.openAlexFetch).toHaveBeenCalledTimes(2);
  });

  it("only fetches the countries that are needed", async () => {
    const result = await resolvePlaceInstitutions([], [{ country: "CI", name: "Abidjan" }]);
    expect(result.ids).toEqual(["I5"]);
    expect(mocks.openAlexFetch).toHaveBeenCalledTimes(1);
  });
});
