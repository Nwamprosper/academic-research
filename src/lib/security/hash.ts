import { createHash } from "node:crypto";

/** Salted hash of a value (IPs, codes): comparable between rows, never reversible to the raw value. */
export function saltedHash(value: string, length = 32): string {
  const salt = process.env.AUTH_SECRET ?? "dev-salt";
  return createHash("sha256").update(`${salt}:${value}`).digest("hex").slice(0, length);
}
