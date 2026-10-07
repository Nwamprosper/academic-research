/** "Ref K7Q2MZP-AB3DEF7GHJ" (public code and watermark id), or one code tried as both. */
export function parseTraceQuery(raw: string): { publicCode: string | null; watermarkId: string | null } {
  const q = raw.trim().replace(/^ref\s+/i, "").replace(/\s+/g, "").toUpperCase();
  if (!q) return { publicCode: null, watermarkId: null };
  const m = q.match(/^([A-Z0-9]{4,12})-([A-Z0-9]{6,20})$/);
  if (m) return { publicCode: m[1], watermarkId: m[2] };
  return { publicCode: q, watermarkId: q };
}
