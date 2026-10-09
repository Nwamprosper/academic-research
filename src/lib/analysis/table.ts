// Reads uploaded results data into a plain table of text cells (null = empty). Types are decided later
// (columns.ts), so nothing here guesses what a value means.

export const MAX_DATASET_ROWS = 20_000;
export const MAX_DATASET_COLUMNS = 100;
export const MAX_SHEETS = 5;
const MAX_CELL_CHARS = 500;

export type RawTable = {
  headers: string[];
  rows: (string | null)[][];
  /** Rows or columns beyond the limits were left out. */
  truncated: boolean;
};

export type Sheet = { name: string; table: RawTable };

const DELIMITERS = [",", ";", "\t", "|"] as const;

/** Splits delimited text into records (RFC 4180 quoting; quoted fields may span lines). */
export function splitDelimited(text: string, delimiter: string, maxRecords = Infinity): string[][] {
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let quoted = false;
  let i = 0;
  const pushRecord = () => {
    record.push(field);
    records.push(record);
    record = [];
    field = "";
  };
  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        field += ch;
      }
      i += 1;
      continue;
    }
    if (ch === '"' && field.trim() === "") {
      quoted = true;
      field = "";
    } else if (ch === delimiter) {
      record.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      pushRecord();
      if (records.length >= maxRecords) return records;
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
    } else {
      field += ch;
    }
    i += 1;
  }
  if (field !== "" || record.length) pushRecord();
  return records;
}

/** The delimiter giving the most columns with the same count on the first lines. */
export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 20_000);
  let best: string = ",";
  let bestScore = -1;
  for (const d of DELIMITERS) {
    const records = splitDelimited(sample, d, 20).filter((r) => r.some((c) => c.trim()));
    if (!records.length) continue;
    const counts = records.map((r) => r.length);
    const first = counts[0];
    if (first < 2) continue;
    const consistent = counts.filter((c) => c === first).length / counts.length;
    const score = consistent * first;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

function cell(value: string): string | null {
  const v = value.replace(/\s+/g, " ").trim().slice(0, MAX_CELL_CHARS);
  return v === "" ? null : v;
}

/** Unique, non-empty column names ("Column 3" for blanks, "Age (2)" for repeats). */
export function headerNames(raw: (string | null)[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    const base = (h ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || `Column ${i + 1}`;
    const key = base.toLowerCase();
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

/** Builds a table from records: the first non-empty record is the header; empty rows are dropped. */
export function tableFromRecords(records: (string | null)[][]): RawTable {
  const nonEmpty = records.filter((r) => r.some((c) => c != null && String(c).trim() !== ""));
  if (!nonEmpty.length) return { headers: [], rows: [], truncated: false };
  const width = Math.max(...nonEmpty.slice(0, 1000).map((r) => r.length));
  let truncated = width > MAX_DATASET_COLUMNS || nonEmpty.length - 1 > MAX_DATASET_ROWS;
  const columns = Math.min(width, MAX_DATASET_COLUMNS);
  const headers = headerNames(Array.from({ length: columns }, (_, i) => nonEmpty[0][i] ?? null));
  const rows = nonEmpty.slice(1, MAX_DATASET_ROWS + 1).map((r) => {
    if (r.length > columns && r.slice(columns).some((c) => c != null && String(c).trim() !== "")) truncated = true;
    return Array.from({ length: columns }, (_, i) => (r[i] == null ? null : cell(String(r[i]))));
  });
  // Trailing columns with neither a header nor any value are dropped.
  let keep = columns;
  while (keep > 0 && !nonEmpty[0][keep - 1]?.toString().trim() && rows.every((r) => r[keep - 1] == null)) keep -= 1;
  return { headers: headers.slice(0, keep), rows: rows.map((r) => r.slice(0, keep)), truncated };
}

export function parseDelimited(text: string): RawTable {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const delimiter = detectDelimiter(clean);
  return tableFromRecords(splitDelimited(clean, delimiter, MAX_DATASET_ROWS + 2));
}

/** Every sheet with data (up to MAX_SHEETS); formulas give their cached results. */
export async function parseXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const ExcelJS = (await import("exceljs")).default;
  const { cellText } = await import("@/lib/uploads/extract");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  const sheets: Sheet[] = [];
  workbook.eachSheet((sheet) => {
    if (sheets.length >= MAX_SHEETS) return;
    const records: (string | null)[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (records.length > MAX_DATASET_ROWS + 1) return;
      const values = Array.isArray(row.values) ? row.values.slice(1, MAX_DATASET_COLUMNS + 2) : [];
      records.push(values.map((v) => cellText(v) || null));
    });
    const table = tableFromRecords(records);
    if (table.headers.length && table.rows.length) sheets.push({ name: sheet.name.slice(0, 60), table });
  });
  return sheets;
}
