import { describe, expect, it } from "vitest";
import { SUPPORT_HOURS_DEFAULTS } from "@/lib/feedback/config-schema";
import { jsonLdText, organizationJsonLd } from "../organization";

const handles = [
  { platform: "x" as const, handle: "@libresci", url: "https://x.com/libresci" },
  { platform: "linkedin" as const, handle: "Libresci", url: "https://www.linkedin.com/company/libresci" },
];

describe("Organization structured data", () => {
  it("names Libresci with its logo, support contact and social profiles", () => {
    const data = organizationJsonLd("https://libresci.com/", handles, SUPPORT_HOURS_DEFAULTS);
    expect(data).toMatchObject({
      "@type": "Organization",
      name: "Libresci",
      url: "https://libresci.com",
      logo: "https://libresci.com/brand/libresci-icon-512.png",
      email: "support@libresci.com",
      sameAs: ["https://x.com/libresci", "https://www.linkedin.com/company/libresci"],
    });
    expect(data.contactPoint.hoursAvailable).toEqual({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: expect.arrayContaining(["https://schema.org/Sunday", "https://schema.org/Saturday"]),
      opens: "09:00:00+01:00",
      closes: "21:00:00+01:00",
    });
  });

  it("leaves out sameAs until handles are set, and handles a midnight close", () => {
    const data = organizationJsonLd("https://libresci.com", [], { days: [1], openHour: 0, closeHour: 24 });
    expect("sameAs" in data).toBe(false);
    expect(data.contactPoint.hoursAvailable.closes).toBe("23:59:00+01:00");
  });

  it("escapes text that could close the script tag", () => {
    const text = jsonLdText({ name: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("</script>");
    expect(JSON.parse(text).name).toBe("</script><script>alert(1)</script>");
  });
});
