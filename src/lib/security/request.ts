import "server-only";
import { headers } from "next/headers";
import { browserId } from "./browser";
import { saltedHash } from "./hash";

export type RequestContext = { ipHash: string | null; deviceId: string | null; country: string | null };

function ipHashOf(h: Headers): string | null {
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  return ip ? saltedHash(`ip:${ip}`) : null;
}

/** IP hash of the current request (null outside a request or without a forwarded address). */
export async function requestIpHash(): Promise<string | null> {
  const h = await headers().catch(() => null);
  return h ? ipHashOf(h) : null;
}

/** IP hash, browser id and country header of the current request, for abuse checks and the pricing region. */
export async function requestContext(): Promise<RequestContext> {
  const [h, device] = await Promise.all([headers(), browserId()]);
  return {
    ipHash: ipHashOf(h),
    deviceId: device,
    country: h.get("x-vercel-ip-country"),
  };
}

/** NG or INTL from Vercel's country header (local development opens on NG). */
export function regionFromCountry(country: string | null): "NG" | "INTL" {
  if (!country) return "NG";
  return country.toUpperCase() === "NG" ? "NG" : "INTL";
}
