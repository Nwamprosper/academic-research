import "server-only";
import { headers } from "next/headers";
import { browserId } from "./browser";
import { saltedHash } from "./hash";

export type RequestContext = { ipHash: string | null; deviceId: string | null; country: string | null };

/** IP hash, browser id and country header of the current request, for abuse checks and the pricing region. */
export async function requestContext(): Promise<RequestContext> {
  const [h, device] = await Promise.all([headers(), browserId()]);
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  return {
    ipHash: ip ? saltedHash(`ip:${ip}`) : null,
    deviceId: device,
    country: h.get("x-vercel-ip-country"),
  };
}

/** NG or INTL from Vercel's country header (local development opens on NG). */
export function regionFromCountry(country: string | null): "NG" | "INTL" {
  if (!country) return "NG";
  return country.toUpperCase() === "NG" ? "NG" : "INTL";
}
