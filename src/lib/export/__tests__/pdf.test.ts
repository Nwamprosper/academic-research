import { describe, expect, it } from "vitest";
import { findLocalBrowser, isServerless } from "../pdf";

const env = (vars: Record<string, string>) => vars as NodeJS.ProcessEnv;

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

describe("browser discovery", () => {
  it("prefers CHROME_EXECUTABLE_PATH when it exists, and reports none when it does not", () => {
    expect(findLocalBrowser(env({ CHROME_EXECUTABLE_PATH: "D:\\chrome.exe" }), "win32", (f) => f === "D:\\chrome.exe")).toBe("D:\\chrome.exe");
    expect(findLocalBrowser(env({ CHROME_EXECUTABLE_PATH: "D:\\missing.exe" }), "win32", (f) => f === EDGE)).toBeNull();
  });

  it("falls back to installed Chrome, then Edge, on Windows", () => {
    expect(findLocalBrowser(env({}), "win32", (f) => f === EDGE)).toBe(EDGE);
    expect(findLocalBrowser(env({}), "win32", (f) => f.endsWith("chrome.exe") || f === EDGE)).toBe(
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    );
    expect(findLocalBrowser(env({}), "win32", () => false)).toBeNull();
  });

  it("detects Vercel and Lambda", () => {
    expect(isServerless(env({ VERCEL: "1" }))).toBe(true);
    expect(isServerless(env({ AWS_LAMBDA_FUNCTION_NAME: "fn" }))).toBe(true);
    expect(isServerless(env({}))).toBe(false);
  });
});
