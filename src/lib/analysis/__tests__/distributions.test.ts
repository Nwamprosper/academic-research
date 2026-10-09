import { describe, expect, it } from "vitest";
import {
  chiSquareUpper,
  fUpper,
  logGamma,
  normalCdf,
  normalQuantile,
  ptukey,
  qtukey,
  tCdf,
  tQuantile,
  tTwoSided,
} from "../distributions";

describe("distributions against R reference values", () => {
  it("logGamma", () => {
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
    expect(logGamma(10)).toBeCloseTo(Math.log(362880), 10);
  });

  it("normal", () => {
    expect(normalCdf(1.959963984540054)).toBeCloseTo(0.975, 12);
    expect(normalCdf(-3)).toBeCloseTo(0.001349898031630, 12);
    expect(normalCdf(0)).toBe(0.5);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959963984540054, 9);
    expect(normalQuantile(0.001)).toBeCloseTo(-3.090232306167813, 9);
  });

  it("Student t", () => {
    expect(tCdf(2, 10)).toBeCloseTo(1 - 0.07338803 / 2, 7);
    expect(tTwoSided(2, 10)).toBeCloseTo(0.07338803, 7);
    expect(tTwoSided(-2, 10)).toBeCloseTo(0.07338803, 7);
    expect(tQuantile(0.975, 10)).toBeCloseTo(2.228139, 6);
    expect(tQuantile(0.975, 30)).toBeCloseTo(2.042272, 6);
    expect(tQuantile(0.975, 1)).toBeCloseTo(12.7062, 4);
    expect(tQuantile(0.025, 10)).toBeCloseTo(-2.228139, 6);
  });

  it("F (closed form for df1 = 2)", () => {
    expect(fUpper(3, 2, 20)).toBeCloseTo(Math.pow(1.3, -10), 12);
    expect(fUpper(3.492828, 2, 20)).toBeCloseTo(0.05, 6);
    expect(fUpper(4.351244, 1, 20)).toBeCloseTo(0.05, 6);
    expect(fUpper(0, 3, 10)).toBe(1);
  });

  it("chi-square", () => {
    expect(chiSquareUpper(3.841459, 1)).toBeCloseTo(0.05, 6);
    expect(chiSquareUpper(5.991465, 2)).toBeCloseTo(Math.exp(-5.991465 / 2), 12);
    expect(chiSquareUpper(11.0705, 5)).toBeCloseTo(0.05, 5);
  });

  it("studentised range", () => {
    expect(qtukey(0.95, 2, 10)).toBeCloseTo(tQuantile(0.975, 10) * Math.SQRT2, 4);
    expect(qtukey(0.95, 3, 12)).toBeCloseTo(3.772929, 3);
    expect(qtukey(0.95, 4, 20)).toBeCloseTo(3.958293, 3);
    expect(ptukey(3.772929, 3, 12)).toBeCloseTo(0.95, 4);
  });
});
