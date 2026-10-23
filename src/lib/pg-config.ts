/**
 * node-postgres ignores libpq's `channel_binding` and warns on `sslmode=require` (which it already
 * treats as `verify-full`). Map both to its explicit options so Neon URLs work unchanged.
 */
export function pgConfig(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const enableChannelBinding = url.searchParams.get("channel_binding") === "require";
  url.searchParams.delete("channel_binding");
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");
  // The throwaway PGlite database used by the e2e sweep serves one connection at a time.
  const max = Number(process.env.PG_POOL_MAX);
  return { connectionString: url.toString(), enableChannelBinding, ...(max > 0 ? { max } : {}) };
}
