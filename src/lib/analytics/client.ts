"use client";

import type { AnalyticsEventName, EventProps } from "./events";

/**
 * Sends a browser-side product event. Fire-and-forget: it never throws and never delays the action.
 * The landing page's UTM parameters are passed along when present.
 */
export function sendEvent(name: AnalyticsEventName, props?: EventProps): void {
  try {
    const search = window.location.search;
    const body = JSON.stringify({ name, props, path: window.location.pathname, utm: search.includes("utm_") ? search : undefined });
    void fetch("/api/analytics", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    // Analytics must never break the page.
  }
}
