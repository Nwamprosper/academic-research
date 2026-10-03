import type { Brief } from "@/lib/brief/schema";

/** Background papers found automatically for an IT report that has no selected papers. */
export const AUTO_PAPER_COUNT = 5;

const MAX_QUERY_WORDS = 8;

const STOPWORDS = new Set(
  (
    "a an and are as at be been by for from had has have i in into is it its my of on or our over the their them " +
    "they this to under was we were which while with within during including various etc " +
    "ltd limited plc nigeria nig company co inc services service industrial training siwes student students " +
    "department unit section division office branch head assisted helped did done carried out performed worked " +
    "learnt learned learning also using used use daily weekly"
  ).split(" "),
);

function words(text: string | undefined): string[] {
  return (text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

/**
 * Search query for background papers of an IT report: the student's field (programme or department),
 * the unit they worked in, then the main task keywords and the organisation's sector words. Stopwords,
 * names of the scheme and generic company words are removed; at most eight distinct words.
 * Returns "" when the brief gives nothing to search for.
 */
export function itReportPaperQuery(brief: Partial<Brief> | null | undefined): string {
  if (!brief) return "";
  const ordered = [
    ...words(brief.programme || brief.department),
    ...words(brief.unit),
    ...words(brief.tasks_or_activities),
    ...words(brief.training_organization),
    ...words(brief.title_or_topic),
  ];
  const picked: string[] = [];
  for (const word of ordered) {
    if (!picked.includes(word)) picked.push(word);
    if (picked.length >= MAX_QUERY_WORDS) break;
  }
  return picked.join(" ");
}
