/**
 * node-postgres ignores libpq's `channel_binding` and warns on `sslmode=require` (which it already
 * treats as `verify-full`). Map both to its explicit options so Neon URLs work unchanged.
 */
export function pgConfig(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const enableChannelBinding = url.searchParams.get("channel_binding") === "require";
  url.searchParams.delete("channel_binding");
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");
  return { connectionString: url.toString(), enableChannelBinding };
}
