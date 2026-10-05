/** Reading the reply for a photographed marked page. Client-safe and pure. */

export type PhotoReading = { printed: string; notes: string[] };

const NOTHING = "No readable content.";

/** Splits the reply into the printed text and the handwritten notes; null when the page could not be read. */
export function parsePhotoReading(reply: string): PhotoReading | null {
  const text = reply.replace(/\r\n?/g, "\n").trim();
  if (!text || text === NOTHING) return null;
  const printedAt = text.search(/^PRINTED:[ \t]*$/m);
  const notesAt = text.search(/^NOTES:[ \t]*$/m);
  if (printedAt < 0) return null;
  const printed = text
    .slice(printedAt, notesAt > printedAt ? notesAt : undefined)
    .replace(/^PRINTED:[ \t]*\n?/, "")
    .trim();
  const notes =
    notesAt > printedAt
      ? text
          .slice(notesAt)
          .replace(/^NOTES:[ \t]*\n?/, "")
          .split("\n")
          .map((line) => line.replace(/^\s*[-*•][ \t]*/, "").trim())
          .filter((line) => line && line.toLowerCase() !== "none")
      : [];
  if (!printed && !notes.length) return null;
  return { printed, notes };
}
