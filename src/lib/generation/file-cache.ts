/** Reuse of uploaded-file summary sections (pure; no database). */

export type CachedFileSection = {
  paperId: string;
  source: string;
  validation: { ok: boolean };
  workType?: string;
  fileVersion?: string;
};

export function fileCacheKey(refKey: string, version: string | undefined): string {
  return `${refKey}@${version ?? ""}`;
}

/**
 * Validated file sections from earlier outputs (newest first), keyed by file and version. Sections stored
 * before versions were recorded, failed ones and other work types are never reused.
 */
export function indexFileSections<S extends CachedFileSection>(outputs: (S[] | undefined)[], workType: string): Map<string, S> {
  const found = new Map<string, S>();
  for (const sections of outputs) {
    for (const s of sections ?? []) {
      if (s.source !== "upload" || !s.fileVersion || !s.validation.ok || (s.workType ?? "general") !== workType) continue;
      const key = fileCacheKey(s.paperId, s.fileVersion);
      if (!found.has(key)) found.set(key, s);
    }
  }
  return found;
}
