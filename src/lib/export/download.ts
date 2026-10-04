/** `Content-Disposition` for an export download; the name is already ASCII-safe (`exportFileName`). */
export function contentDisposition(filename: string): string {
  return `attachment; filename="${filename.replace(/["\\]/g, "")}"`;
}
