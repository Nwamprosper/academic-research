/**
 * UTM tagging for links leaving or pointing back to Libresci (share captions, share buttons, handles),
 * so visits and sign-ups from shared posts can be counted.
 */
export type Utm = { source: string; medium: string; campaign: string; content?: string };

const UTM_FIELDS = ["source", "medium", "campaign", "content"] as const;

/** Lower-case letters, digits, "-" and "_" only, at most 60 characters: no personal data fits through. */
export function cleanUtmValue(value: string | null | undefined): string | null {
  const v = value?.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return v ? v : null;
}

/** Adds utm_* parameters to an absolute URL, replacing any already there; other parameters and the hash stay. */
export function withUtm(url: string, utm: Utm): string {
  const u = new URL(url);
  for (const field of UTM_FIELDS) {
    const value = cleanUtmValue(utm[field]);
    if (value) u.searchParams.set(`utm_${field}`, value);
    else u.searchParams.delete(`utm_${field}`);
  }
  return u.toString();
}

export type ArrivalUtm = { utmSource: string | null; utmMedium: string | null; utmCampaign: string | null };

/** The UTM fields of an arrival (search params of the landing URL), cleaned. */
export function readUtm(params: URLSearchParams | Record<string, string | string[] | undefined>): ArrivalUtm {
  const get = (name: string): string | null => {
    if (params instanceof URLSearchParams) return params.get(name);
    const raw = params[name];
    return Array.isArray(raw) ? (raw[0] ?? null) : (raw ?? null);
  };
  return { utmSource: cleanUtmValue(get("utm_source")), utmMedium: cleanUtmValue(get("utm_medium")), utmCampaign: cleanUtmValue(get("utm_campaign")) };
}
