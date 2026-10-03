import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Fonts and KaTeX styles for print HTML, inlined as base64 data URLs so the headless browser never loads
 * anything from disk or the network. Files come from node_modules (traced into the export function via
 * `outputFileTracingIncludes` in next.config.ts) and are read once per server instance.
 */
const ROOT = process.cwd();
const KATEX_DIR = path.join(ROOT, "node_modules", "katex", "dist");
const FONT_DIR = path.join(ROOT, "node_modules", "@fontsource");

/** Weights and styles used by the print stylesheet. */
const FONT_FILES = ["400.css", "400-italic.css", "700.css", "700-italic.css"];
/** Subsets kept: Latin plus Latin Extended and Vietnamese (covers Yoruba and Igbo diacritics such as ẹ, ọ, ṣ). */
const FONT_SUBSETS = new Set(["latin", "latin-ext", "vietnamese"]);

async function dataUrl(file: string): Promise<string> {
  const bytes = await readFile(file);
  return `url(data:font/woff2;base64,${bytes.toString("base64")}) format("woff2")`;
}

async function replaceAsync(input: string, re: RegExp, replace: (match: RegExpExecArray) => Promise<string>): Promise<string> {
  const parts: (string | Promise<string>)[] = [];
  let last = 0;
  for (const match of input.matchAll(re)) {
    parts.push(input.slice(last, match.index), replace(match as RegExpExecArray));
    last = match.index! + match[0].length;
  }
  parts.push(input.slice(last));
  return (await Promise.all(parts)).join("");
}

/** KaTeX CSS with each @font-face reduced to its WOFF2 file as a data URL. */
async function katexCss(): Promise<string> {
  const css = await readFile(path.join(KATEX_DIR, "katex.min.css"), "utf8");
  return replaceAsync(css, /src:url\(fonts\/([\w-]+\.woff2)\)[^;}]*/g, async (m) => `src:${await dataUrl(path.join(KATEX_DIR, "fonts", m[1]))}`);
}

async function familyCss(family: string): Promise<string> {
  const dir = path.join(FONT_DIR, family);
  const faceRe = new RegExp(`\\/\\* ${family}-([a-z-]+)-\\d+-(?:normal|italic) \\*\\/\\s*(@font-face\\s*\\{[^}]*\\})`, "g");
  const blocks: Promise<string>[] = [];
  for (const file of FONT_FILES) {
    const css = await readFile(path.join(dir, file), "utf8");
    for (const match of css.matchAll(faceRe)) {
      if (!FONT_SUBSETS.has(match[1])) continue;
      blocks.push(
        replaceAsync(match[2], /src:\s*url\(\.\/files\/([\w-]+\.woff2)\)[^;]*/g, async (m) => `src: ${await dataUrl(path.join(dir, "files", m[1]))}`),
      );
    }
  }
  return (await Promise.all(blocks)).join("\n");
}

/** `fontCss` is Tinos (same letter widths as Times New Roman); `sansCss` is Arimo (same as Arial). */
export type PrintAssets = { fontCss: string; sansCss: string; mathCss: string };

let cached: Promise<PrintAssets> | null = null;

/**
 * @font-face rules and the KaTeX stylesheet with embedded fonts, built once per server process and kept
 * in memory (no file reads or base64 encoding per export). The sans and KaTeX parts are only inserted
 * into documents that need them.
 */
export function printAssets(): Promise<PrintAssets> {
  cached ??= Promise.all([familyCss("tinos"), familyCss("arimo"), katexCss()])
    .then(([fontCss, sansCss, mathCss]) => ({ fontCss, sansCss, mathCss }))
    .catch((error) => {
      cached = null;
      throw error;
    });
  return cached;
}
