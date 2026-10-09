import { describe, expect, it } from "vitest";
import { fUpper, qtukey, tQuantile, tTwoSided } from "../distributions";
import {
  anova,
  chiSquareGoodnessOfFit,
  chiSquareIndependence,
  correlation,
  describe as describeVar,
  fisherExact2x2,
  frequencies,
  independentT,
  oneSampleT,
  pairedT,
  ranks,
  regression,
  shapiroWilk,
  shapiroWilkCoefficients,
} from "../stats";

describe("descriptives", () => {
  it("matches hand-computed values (SPSS quartiles)", () => {
    const d = describeVar([2, 4, 4, 4, 5, 5, 7, 9, null])!;
    expect(d.n).toBe(8);
    expect(d.missing).toBe(1);
    expect(d.mean).toBe(5);
    expect(d.median).toBe(4.5);
    expect(d.mode).toEqual([4]);
    expect(d.variance).toBeCloseTo(32 / 7, 12);
    expect(d.q1).toBe(4);
    expect(d.q3).toBe(6.5);
    expect(d.range).toBe(7);
  });

  it("returns null without data and no mode when all values are unique", () => {
    expect(describeVar([null, undefined])).toBeNull();
    expect(describeVar([1, 2, 3])!.mode).toEqual([]);
  });
});

describe("frequencies", () => {
  it("counts, valid and cumulative percentages, numeric order", () => {
    const f = frequencies(["2", "1", "1", null, "3"]);
    expect(f.n).toBe(4);
    expect(f.missing).toBe(1);
    expect(f.rows.map((r) => r.value)).toEqual(["1", "2", "3"]);
    expect(f.rows[0].count).toBe(2);
    expect(f.rows[0].percent).toBe(40);
    expect(f.rows[0].validPercent).toBe(50);
    expect(f.rows[2].cumulativePercent).toBeCloseTo(100, 10);
  });
});

describe("t-tests", () => {
  it("one-sample", () => {
    const r = oneSampleT([5, 7, 8, 6, 9], 5)!;
    expect(r.t).toBeCloseTo(2 / Math.sqrt(0.5), 10);
    expect(r.df).toBe(4);
    expect(r.p).toBeCloseTo(tTwoSided(r.t, 4), 12);
    expect(r.cohensD).toBeCloseTo(2 / Math.sqrt(2.5), 10);
    expect(r.ciLow).toBeCloseTo(2 - tQuantile(0.975, 4) * Math.sqrt(0.5), 8);
  });

  it("independent, equal spreads: Student and Welch agree", () => {
    const r = independentT([1, 2, 3, 4, 5, 3, 4, 5, 6, 7], ["a", "a", "a", "a", "a", "b", "b", "b", "b", "b"], ["a", "b"])!;
    expect(r.student.t).toBeCloseTo(-2, 10);
    expect(r.student.df).toBe(8);
    expect(r.welch.df).toBeCloseTo(8, 10);
    expect(r.student.p).toBeCloseTo(0.0805162, 6);
    expect(r.welch.cohensD).toBeCloseTo(-2 / Math.sqrt(2.5), 10);
    expect(r.levene!.f).toBeCloseTo(0, 10);
    expect(r.reported).toBe("welch");
  });

  it("independent, unequal spreads: Welch–Satterthwaite df", () => {
    const r = independentT([1, 2, 3, 2, 4, 6, 8, 10], ["x", "x", "x", "y", "y", "y", "y", "y"], ["x", "y"])!;
    const se = Math.sqrt(1 / 3 + 10 / 5);
    expect(r.welch.t).toBeCloseTo(-4 / se, 10);
    expect(r.welch.df).toBeCloseTo((1 / 3 + 2) ** 2 / ((1 / 3) ** 2 / 2 + 4 / 4), 10);
  });

  it("paired", () => {
    const r = pairedT([10, 12, 14], [9, 11, 11])!;
    expect(r.meanDifference).toBeCloseTo(5 / 3, 12);
    expect(r.t).toBeCloseTo(2.5, 10);
    expect(r.df).toBe(2);
  });
});

describe("correlation and regression", () => {
  const x = [1, 2, 3, 4, 5];
  const y = [2, 4, 5, 4, 5];

  it("Pearson and Spearman (ties averaged)", () => {
    expect(correlation(x, y)!.r).toBeCloseTo(6 / Math.sqrt(60), 12);
    expect(ranks([2, 4, 5, 4, 5])).toEqual([1, 2.5, 4.5, 2.5, 4.5]);
    const s = correlation(x, y, "spearman")!;
    expect(s.r).toBeCloseTo(7 / Math.sqrt(90), 12);
    expect(s.df).toBe(3);
  });

  it("simple linear regression", () => {
    const r = regression(x, y)!;
    expect(r.slope.estimate).toBeCloseTo(0.6, 12);
    expect(r.intercept.estimate).toBeCloseTo(2.2, 12);
    expect(r.rSquared).toBeCloseTo(0.6, 12);
    expect(r.f).toBeCloseTo(4.5, 10);
    expect(r.slope.t ** 2).toBeCloseTo(r.f, 10);
    expect(r.p).toBeCloseTo(r.slope.p, 10);
    expect(r.adjustedRSquared).toBeCloseTo(1 - (0.4 * 4) / 3, 12);
  });
});

describe("chi-square", () => {
  it("independence with expected counts and Cramér's V", () => {
    const a = [...Array(10).fill("r1"), ...Array(20).fill("r1"), ...Array(30).fill("r2"), ...Array(40).fill("r2")];
    const b = [...Array(10).fill("c1"), ...Array(20).fill("c2"), ...Array(30).fill("c1"), ...Array(40).fill("c2")];
    const r = chiSquareIndependence(a, b)!;
    expect(r.table.expected).toEqual([[12, 18], [28, 42]]);
    expect(r.chiSquare).toBeCloseTo(4 / 12 + 4 / 18 + 4 / 28 + 4 / 42, 12);
    expect(r.df).toBe(1);
    expect(r.cramersV).toBeCloseTo(Math.sqrt(r.chiSquare / 100), 12);
    expect(r.fisherP).not.toBeNull();
  });

  it("Fisher's exact (tea tasting)", () => {
    expect(fisherExact2x2([[3, 1], [1, 3]])).toBeCloseTo(0.4857143, 6);
  });

  it("goodness of fit", () => {
    const v = [...Array(10).fill("A"), ...Array(20).fill("B"), ...Array(30).fill("C")];
    const r = chiSquareGoodnessOfFit(v)!;
    expect(r.chiSquare).toBeCloseTo(10, 12);
    expect(r.df).toBe(2);
    expect(r.p).toBeCloseTo(Math.exp(-5), 12);
  });
});

describe("ANOVA with Tukey HSD", () => {
  it("matches hand-computed values", () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const groups = ["A", "A", "A", "B", "B", "B", "C", "C", "C"];
    const r = anova(values, groups)!;
    expect(r.ssBetween).toBeCloseTo(54, 10);
    expect(r.ssWithin).toBeCloseTo(6, 10);
    expect(r.f).toBeCloseTo(27, 10);
    expect(r.p).toBeCloseTo(fUpper(27, 2, 6), 12);
    expect(r.p).toBeCloseTo(0.001, 10);
    expect(r.etaSquared).toBeCloseTo(0.9, 12);
    expect(r.tukey).toHaveLength(3);
    const ab = r.tukey[0];
    expect(ab.meanDifference).toBe(-3);
    expect(ab.se).toBeCloseTo(Math.sqrt(1 / 3), 12);
    expect(ab.ciHigh - ab.meanDifference).toBeCloseTo(qtukey(0.95, 3, 6) * Math.sqrt(1 / 3), 8);
    expect(ab.p).toBeLessThan(0.05);
    expect(r.tukey[1].p).toBeLessThan(ab.p);
  });
});

describe("Shapiro–Wilk", () => {
  it("coefficients close to the published table (n = 10)", () => {
    const a = shapiroWilkCoefficients(10).slice(5).reverse();
    [0.5739, 0.3291, 0.2141, 0.1224, 0.0399].forEach((v, i) => expect(a[i]).toBeCloseTo(v, 2));
  });

  it("separates normal-looking from skewed data", () => {
    const even = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(shapiroWilk(even)!.p).toBeGreaterThan(0.05);
    const skewed = [1, 1, 1, 1, 2, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144];
    expect(shapiroWilk(skewed)!.p).toBeLessThan(0.01);
    expect(shapiroWilk([1, 1, 1])).toBeNull();
  });
});
