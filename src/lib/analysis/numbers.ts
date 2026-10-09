// Checks that every number quoted in an interpretation comes from the computed results. A number written
// with d decimals matches a computed value that rounds to it at d decimals ("2.3" matches 2.31). Small
// whole numbers (0 to 10), table and figure numbers and conventional thresholds are not checked.

const ALWAYS_ALLOWED = [0.05, 0.01, 0.001, 0.1, 95, 99, 100, 1.5, 3, 5, 30];

/**
 * Every finite number in a value (objects and arrays walked), with absolute values and percentages, plus
 * numbers written inside its text (column names and group labels such as "Level 300").
 */
export function computedNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number" && Number.isFinite(value)) {
    out.push(Math.abs(value));
    if (Math.abs(value) <= 1) out.push(Math.abs(value) * 100);
  } else if (typeof value === "string") {
    for (const t of numberTokens(value)) out.push(t.value);
  } else if (Array.isArray(value)) {
    for (const v of value) computedNumbers(v, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) computedNumbers(v, out);
  }
  return out;
}

export type NumberToken = { text: string; value: number; decimals: number };

const CITE_RE = /\[[PF]\d+:c\d+(?:\s+p\.\s*\d+)?(?:[;,]\s*[PF]\d+:c\d+(?:\s+p\.\s*\d+)?)*\]/g;
const LABEL_RE = /\b(?:Table|Figure|Chapter|Section|Hypothesis|H|RQ|Research question|Objective)\s*\d+(?:\.\d+)*/gi;
const FIGURE_TOKEN = /\[\[(?:figure|figref):[^\]]+\]\]/g;
const NUMBER_RE = /(?<![\w.])-?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?![\w])/g;

export function numberTokens(text: string): NumberToken[] {
  const stripped = text.replace(CITE_RE, " ").replace(FIGURE_TOKEN, " ").replace(LABEL_RE, " ").replace(/\u2212/g, "-");
  const tokens: NumberToken[] = [];
  for (const m of stripped.matchAll(NUMBER_RE)) {
    const raw = m[0];
    if (!raw || raw === "-" || !/\d/.test(raw)) continue;
    const clean = raw.replace(/,/g, "").replace(/^-/, "");
    const value = Number(clean);
    if (!Number.isFinite(value)) continue;
    const decimals = clean.includes(".") ? clean.split(".")[1].length : 0;
    tokens.push({ text: raw, value, decimals });
  }
  return tokens;
}

function roundTo(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f + 1e-9) / f;
}

/**
 * The sentences of `text` that carry no source label: in a discussion these speak for the present study, so
 * their figures must come from the computed results. Cited sentences may quote a study's own figures.
 */
export function uncitedText(text: string): string {
  const cited = new RegExp(CITE_RE.source);
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z(["“$])/))
    .filter((sentence) => !cited.test(sentence))
    .join("\n");
}

/** Numbers in `text` that match no computed value (unique, in order of appearance). */
export function unmatchedNumbers(text: string, computed: number[]): string[] {
  const values = [...computed, ...ALWAYS_ALLOWED];
  const bad: string[] = [];
  for (const t of numberTokens(text)) {
    if (t.decimals === 0 && t.value <= 10) continue;
    const ok = values.some((v) => Math.abs(roundTo(v, t.decimals) - t.value) < 1e-9 || (t.decimals === 0 && Math.round(v) === t.value));
    if (!ok && !bad.includes(t.text)) bad.push(t.text);
  }
  return bad;
}
