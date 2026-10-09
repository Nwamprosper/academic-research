import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SocialLinks } from "../social-links";

const handles = [
  { platform: "x" as const, handle: "@libresci", url: "https://x.com/libresci" },
  { platform: "youtube" as const, handle: "Libresci", url: "https://www.youtube.com/@libresci" },
];

const render = (list: typeof handles, variant: "block" | "footer") => renderToStaticMarkup(createElement(SocialLinks, { handles: list, variant }));

describe("SocialLinks", () => {
  it("renders nothing until handles are set", () => {
    expect(render([], "block")).toBe("");
    expect(render([], "footer")).toBe("");
  });

  it("opens each handle in a new tab with noopener and a descriptive label", () => {
    const html = render(handles, "block");
    expect(html).toContain("Follow us and tell the community");
    expect(html).toContain('href="https://x.com/libresci"');
    expect(html.match(/target="_blank"/g)).toHaveLength(2);
    expect(html.match(/rel="noopener"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="YouTube: Libresci (opens in a new tab)"');
  });

  it("shows a compact row in the footer", () => {
    const html = render(handles, "footer");
    expect(html).toContain("Follow Libresci");
    expect(html).not.toContain("Follow us and tell the community");
  });
});
