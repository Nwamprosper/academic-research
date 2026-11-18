/**
 * Makes extracted or fetched text safe to store in Postgres: removes NUL and other control characters
 * (keeps tab, newline, carriage return) and replaces lone surrogates, which UTF-8 cannot encode.
 */
export function cleanText(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "�");
}
