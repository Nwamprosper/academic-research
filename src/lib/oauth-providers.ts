/** Safe to import from client components: no secrets, only ids and labels. */
export const OAUTH_PROVIDERS = [
  { id: "google", label: "Google" },
] as const;

export type OAuthProviderId = (typeof OAUTH_PROVIDERS)[number]["id"];

export function isOAuthProviderId(value: unknown): value is OAuthProviderId {
  return OAUTH_PROVIDERS.some((p) => p.id === value);
}
