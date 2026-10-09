import type { Cat, Num } from "./stats";
import type { RawTable } from "./table";

/**
 * numeric: measured values (age, score). ordinal: ordered codes such as a 1–5 Likert item (usable as
 * numbers or as categories). categorical: groups (gender, faculty). date, text (free answers) and
 * identifier (respondent numbers) are never analysed.
 */
export const COLUMN_TYPES = ["numeric", "ordinal", "categorical", "date", "text", "identifier"] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export const NUMERIC_TYPES: ReadonlySet<ColumnType> = new Set(["numeric", "ordinal"]);
export const CATEGORY_TYPES: ReadonlySet<ColumnType> = new Set(["categorical", "ordinal"]);

export type DatasetColumn = {
  /** Position in the table; stable while the dataset exists. */
  index: number;
  name: string;
  type: ColumnType;
  inferred: ColumnType;
  /** Code → label, for example { "1": "Male", "2": "Female" }. */
  valueLabels: Record<string, string>;
  /** Extra values treated as missing (for example "99"); the common blanks are always missing. */
  missingCodes: string[];
  missing: number;
  distinct: number;
  examples: string[];
};

const ALWAYS_MISSING = new Set(["na", "n/a", "nil", "null", "none", "missing", "-", "--", ".", "?", "#n/a", "nan"]);

export function isMissing(value: string | null | undefined, extra: readonly string[] = []): boolean {
  if (value == null) return true;
  const v = value.trim();
  return v === "" || ALWAYS_MISSING.has(v.toLowerCase()) || extra.includes(v);
}

const NUMBER_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
const THOUSANDS_RE = /^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const DATE_RE = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/;
const ID_NAME_RE = /(^|\b)(id|s\/?n|serial|code|respondent|no\.?|number|matric)(\b|$)/i;

/** A number from a cell ("1,250", "45%" and "12.5" are numbers), else null. */
export function parseNumber(value: string | null | undefined): number | null {
  if (value == null) return null;
  let v = value.trim().replace(/%$/, "").trim();
  if (THOUSANDS_RE.test(v)) v = v.replace(/,/g, "");
  if (!NUMBER_RE.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function inferType(name: string, values: (string | null)[]): ColumnType {
  const present = values.filter((v): v is string => !isMissing(v));
  if (!present.length) return "text";
  const distinct = new Set(present).size;
  const numbers = present.map(parseNumber);
  const numericShare = numbers.filter((n) => n !== null).length / present.length;
  if (distinct === present.length && present.length >= 10 && ID_NAME_RE.test(name)) return "identifier";
  if (numericShare >= 0.95) {
    const valid = numbers.filter((n): n is number => n !== null);
    const integers = valid.every((n) => Number.isInteger(n));
    if (integers && distinct <= 7 && present.length >= 2 * distinct) return "ordinal";
    if (integers && distinct === present.length && present.length >= 10 && isSequence(valid)) return "identifier";
    return "numeric";
  }
  if (present.filter((v) => DATE_RE.test(v)).length / present.length >= 0.95) return "date";
  const averageLength = present.reduce((s, v) => s + v.length, 0) / present.length;
  if (distinct > Math.max(20, present.length * 0.5) && averageLength > 25) return "text";
  if (distinct === present.length && present.length >= 10) return "identifier";
  return distinct <= Math.max(30, present.length * 0.5) ? "categorical" : "text";
}

function isSequence(values: number[]): boolean {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.every((v, i) => i === 0 || v - sorted[i - 1] === 1);
}

export function profileColumns(table: RawTable): DatasetColumn[] {
  return table.headers.map((name, index) => {
    const values = table.rows.map((r) => r[index] ?? null);
    const present = values.filter((v): v is string => !isMissing(v));
    const type = inferType(name, values);
    return {
      index,
      name,
      type,
      inferred: type,
      valueLabels: {},
      missingCodes: [],
      missing: values.length - present.length,
      distinct: new Set(present).size,
      examples: [...new Set(present)].slice(0, 5),
    };
  });
}

/** Numbers of one column, with missing values (and unparseable cells) as null. */
export function numericValues(rows: (string | null)[][], column: DatasetColumn): Num[] {
  return rows.map((r) => {
    const v = r[column.index];
    return isMissing(v, column.missingCodes) ? null : parseNumber(v);
  });
}

/** Category labels of one column (value labels applied), with missing values as null. */
export function categoryValues(rows: (string | null)[][], column: DatasetColumn): Cat[] {
  return rows.map((r) => {
    const v = r[column.index];
    if (isMissing(v, column.missingCodes)) return null;
    const key = v!.trim();
    return column.valueLabels[key] ?? key;
  });
}

/** Category order: the value-label codes first (in code order), then any other values. */
export function categoryOrder(column: DatasetColumn): string[] | undefined {
  const codes = Object.keys(column.valueLabels);
  if (!codes.length) return undefined;
  const numeric = codes.every((c) => parseNumber(c) !== null);
  return codes.sort((a, b) => (numeric ? Number(a) - Number(b) : a.localeCompare(b))).map((c) => column.valueLabels[c]);
}
