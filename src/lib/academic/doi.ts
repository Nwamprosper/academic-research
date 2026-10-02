const DOI_PREFIX = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)/i;

export function normalizeDoi(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const doi = raw.trim().replace(DOI_PREFIX, "").trim().toLowerCase();
  return doi.startsWith("10.") ? doi : null;
}

export function doiUrl(doi: string) {
  return `https://doi.org/${doi}`;
}

export function paperKey(doi: string | null, openalexId: string | null) {
  if (doi) return `doi:${doi}`;
  if (openalexId) return `openalex:${openalexId}`;
  return null;
}
