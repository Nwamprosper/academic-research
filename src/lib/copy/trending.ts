export const TRENDING_COPY = {
  regionLabel: "Trending topics by country",
  label: "Trending by country",
  scope: "Most-published topics in the last 30 days (OpenAlex)",
  worldwide: "Worldwide",
  worldwideBadge: "All",
  groupLabel: (name: string, code: string | null) =>
    code ? `Trending topics by authors in ${name}` : "Trending topics worldwide",
  hint: (topic: string, works: number, name: string, code: string | null) =>
    `${topic} · ${works.toLocaleString("en-GB")} papers published in the last 30 days${code ? ` with an author in ${name}` : ""} (OpenAlex)`,
};
