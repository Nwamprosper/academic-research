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
const SERIF_DIR = path.join(ROOT, "node_modules", "@fontsource", "source-serif-4");

/** Weights and styles used by the print stylesheet. */
const SERIF_FILES = ["400.css", "400-italic.css", "700.css", "700-italic.css"];
/** Subsets kept: Latin plus Latin Extended and Vietnamese (covers Yoruba and Igbo diacritics such as ẹ, ọ, ṣ). */
const SERIF_SUBSETS = new Set(["latin", "latin-ext", "vietnamese"]);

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

const SERIF_FACE_RE = /\/\* source-serif-4-([a-z-]+)-\d+-(?:normal|italic) \*\/\s*(@font-face\s*\{[^}]*\})/g;

async function serifCss(): Promise<string> {
  const blocks: Promise<string>[] = [];
  for (const file of SERIF_FILES) {
    const css = await readFile(path.join(SERIF_DIR, file), "utf8");
    for (const match of css.matchAll(SERIF_FACE_RE)) {
      if (!SERIF_SUBSETS.has(match[1])) continue;
      blocks.push(
        replaceAsync(match[2], /src:\s*url\(\.\/files\/([\w-]+\.woff2)\)[^;]*/g, async (m) => `src: ${await dataUrl(path.join(SERIF_DIR, "files", m[1]))}`),
      );
    }
  }
  return (await Promise.all(blocks)).join("\n");
}

export type PrintAssets = { fontCss: string; mathCss: string };

let cached: Promise<PrintAssets> | null = null;

/**
 * @font-face rules for Source Serif 4 and the KaTeX stylesheet with embedded fonts, built once per server
 * process and kept in memory (no file reads or base64 encoding per export). The KaTeX part is only
 * inserted into documents that contain maths.
 */
export function printAssets(): Promise<PrintAssets> {
  cached ??= Promise.all([serifCss(), katexCss()])
    .then(([fontCss, mathCss]) => ({ fontCss, mathCss }))
    .catch((error) => {
      cached = null;
      throw error;
    });
  return cached;
}
