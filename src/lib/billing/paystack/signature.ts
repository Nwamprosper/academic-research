import { createHmac, timingSafeEqual } from "node:crypto";

/** Paystack signs the raw body with HMAC SHA-512 using the secret key (`x-paystack-signature`). */
export function validSignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody, "utf8").digest("hex");
  const given = Buffer.from(header, "utf8");
  const wanted = Buffer.from(expected, "utf8");
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
