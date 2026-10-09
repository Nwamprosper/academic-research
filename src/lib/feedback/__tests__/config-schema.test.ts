import { describe, expect, it } from "vitest";
import {
  CAPTION_TEMPLATE_DEFAULTS,
  FEEDBACK_CONFIG_DEFAULTS,
  formatHandlesText,
  parseFeedbackValue,
  parseHandlesText,
  parseTemplatesText,
  PROMPT_RULES_DEFAULTS,
  resolveFeedbackConfig,
  siteConfigKey,
} from "../config-schema";

describe("prompt rules", () => {
  it("defaults follow the brief: first success, 3 more actions and 7 days, 60 days after a rating, 3 dismissals, 1 minute", () => {
    expect(PROMPT_RULES_DEFAULTS).toEqual({
      enabled: true,
      firstAfterSuccesses: 1,
      retryAfterSuccesses: 3,
      retryAfterDays: 7,
      afterRatingDays: 60,
      maxDismissals: 3,
      sessionGraceSeconds: 60,
    });
    expect(parseFeedbackValue("promptRules", PROMPT_RULES_DEFAULTS)).toEqual(PROMPT_RULES_DEFAULTS);
  });

  it("refuses negative, fractional, missing or out-of-range values", () => {
    expect(parseFeedbackValue("promptRules", { ...PROMPT_RULES_DEFAULTS, retryAfterDays: -1 })).toBeNull();
    expect(parseFeedbackValue("promptRules", { ...PROMPT_RULES_DEFAULTS, maxDismissals: 1.5 })).toBeNull();
    expect(parseFeedbackValue("promptRules", { ...PROMPT_RULES_DEFAULTS, maxDismissals: 0 })).toBeNull();
    expect(parseFeedbackValue("promptRules", { ...PROMPT_RULES_DEFAULTS, afterRatingDays: Number.NaN })).toBeNull();
    const missing: Partial<typeof PROMPT_RULES_DEFAULTS> = { ...PROMPT_RULES_DEFAULTS };
    delete missing.enabled;
    expect(parseFeedbackValue("promptRules", missing)).toBeNull();
  });
});

describe("social handles", () => {
  const x = { platform: "x", handle: "@libresci", url: "https://x.com/libresci" };

  it("accepts https links, one per platform", () => {
    expect(parseFeedbackValue("socialHandles", [x])).toEqual([x]);
    expect(parseFeedbackValue("socialHandles", [])).toEqual([]);
  });

  it("refuses http links, unknown platforms and duplicates", () => {
    expect(parseFeedbackValue("socialHandles", [{ ...x, url: "http://x.com/libresci" }])).toBeNull();
    expect(parseFeedbackValue("socialHandles", [{ ...x, platform: "myspace" }])).toBeNull();
    expect(parseFeedbackValue("socialHandles", [x, { ...x, handle: "@other" }])).toBeNull();
    expect(parseFeedbackValue("socialHandles", [{ ...x, url: "javascript:alert(1)" }])).toBeNull();
  });

  it("round-trips through the admin textarea format", () => {
    const text = "X | @libresci | https://x.com/libresci\n\n linkedin | Libresci | https://www.linkedin.com/company/libresci ";
    const parsed = parseFeedbackValue("socialHandles", parseHandlesText(text));
    expect(parsed).toEqual([x, { platform: "linkedin", handle: "Libresci", url: "https://www.linkedin.com/company/libresci" }]);
    expect(parseHandlesText(formatHandlesText(parsed!))).toEqual(parsed);
  });
});

describe("caption templates", () => {
  it("defaults are valid, first person and branded", () => {
    expect(parseFeedbackValue("captionTemplates", CAPTION_TEMPLATE_DEFAULTS)).toEqual(CAPTION_TEMPLATE_DEFAULTS);
    for (const t of CAPTION_TEMPLATE_DEFAULTS) expect(t).toContain("#Libresci");
  });

  it("refuses rewards, accuracy promises and unknown placeholders", () => {
    expect(parseFeedbackValue("captionTemplates", ["Got 50 bonus coins for posting this! #Libresci"])).toBeNull();
    expect(parseFeedbackValue("captionTemplates", ["Rate us and get a discount on {handle}"])).toBeNull();
    expect(parseFeedbackValue("captionTemplates", ["{handle} gives 100% accurate citations"])).toBeNull();
    expect(parseFeedbackValue("captionTemplates", ["Wrote about {topic} with {handle} today"])).toBeNull();
    expect(parseFeedbackValue("captionTemplates", [])).toBeNull();
  });

  it("reads one template per line, ignoring blank lines", () => {
    expect(parseTemplatesText("  First line here {handle}\r\n\nSecond line {count} #Libresci  ")).toEqual(["First line here {handle}", "Second line {count} #Libresci"]);
  });
});

describe("resolveFeedbackConfig", () => {
  it("uses defaults when nothing is stored", () => {
    expect(resolveFeedbackConfig([])).toEqual(FEEDBACK_CONFIG_DEFAULTS);
  });

  it("applies valid rows and ignores invalid ones", () => {
    const rules = { ...PROMPT_RULES_DEFAULTS, retryAfterDays: 14 };
    const config = resolveFeedbackConfig([
      { key: siteConfigKey("promptRules"), value: rules },
      { key: siteConfigKey("captionTemplates"), value: ["Earn coins!"] },
      { key: "unrelated", value: 1 },
    ]);
    expect(config.promptRules.retryAfterDays).toBe(14);
    expect(config.captionTemplates).toEqual(CAPTION_TEMPLATE_DEFAULTS);
  });

  it("never mutates the defaults", () => {
    const config = resolveFeedbackConfig([]);
    config.captionTemplates.push("changed");
    expect(FEEDBACK_CONFIG_DEFAULTS.captionTemplates).toEqual(CAPTION_TEMPLATE_DEFAULTS);
  });
});
