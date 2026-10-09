import { SUPPORT_EMAIL } from "@/lib/copy";
import type { SocialHandle, SupportHours } from "@/lib/feedback/config-schema";

const DAY_SCHEMA = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d) => `https://schema.org/${d}`);

const pad = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;

/**
 * Organization structured data for the home page: name, address, logo, support contact and chat hours, and
 * `sameAs` with the official social profiles so search engines connect them to Libresci.
 */
export function organizationJsonLd(baseUrl: string, handles: SocialHandle[], hours: SupportHours) {
  const url = baseUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Libresci",
    url,
    logo: `${url}/brand/libresci-icon-512.png`,
    email: SUPPORT_EMAIL,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: SUPPORT_EMAIL,
      availableLanguage: "English",
      hoursAvailable: {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: hours.days.map((d) => DAY_SCHEMA[d]),
        opens: `${pad(hours.openHour)}:00+01:00`,
        closes: `${hours.closeHour === 24 ? "23:59" : pad(hours.closeHour)}:00+01:00`,
      },
    },
    ...(handles.length ? { sameAs: handles.map((h) => h.url) } : {}),
  };
}

/** JSON for a `<script type="application/ld+json">`, with `<` escaped so the text cannot close the tag. */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
