import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_STEP_COPY, OUTPUT_COPY } from "@/lib/copy";
import { CHAT_COPY } from "../chat";
import { COINS_COPY } from "../coins";
import { EXPORT_COPY } from "../export";
import { IT_REPORT_COPY } from "../it-report";
import { UPGRADE_COPY } from "../upgrade";
import { UPLOADS_COPY } from "../uploads";

const COPY_FILES = ["src/lib/copy.ts", ...readdirSync("src/lib/copy").filter((f) => f.endsWith(".ts")).map((f) => join("src/lib/copy", f))];
const COMPONENTS = [
  "add-materials-dialog",
  "chapter-rewrite",
  "citation-style-toggle",
  "export-button",
  "full-document-progress",
  "full-document-setup",
  "guided-project",
  "home-search",
  "next-step-bar",
  "output-document",
  "output-stream",
  "plan-badge",
  "presentation-preview",
  "project-brief",
  "paper-card",
  "project-files",
  "project-outputs",
  "project-view",
  "project-workspace",
  "step-indicator",
  "report-chapters",
  "user-menu",
  "work-type-select",
].map((name) => `src/components/${name}.tsx`);
const PAGES = [
  "src/app/(app)/projects/[id]/outputs/[outputId]/page.tsx",
  "src/app/(app)/projects/[id]/documents/new/page.tsx",
  "src/app/(app)/projects/[id]/documents/[docId]/page.tsx",
  "src/app/(app)/account/page.tsx",
  "src/app/(app)/account/plans/page.tsx",
];

/** String literals and capitalised JSX text of a source file, with comments removed. */
function userFacingText(file: string): string[] {
  const source = readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const literals = [...source.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const jsxText = [...source.matchAll(/>\s*([A-Z][^<>{}=]*?)\s*</g)].map((m) => m[1]);
  return [...literals, ...jsxText];
}

describe("user-facing wording", () => {
  it.each([...COPY_FILES, ...COMPONENTS, ...PAGES])("never says draft, drafts, drafting or drafted: %s", (file) => {
    const hits = userFacingText(file).filter((text) => /\bdraft/i.test(text));
    expect(hits).toEqual([]);
  });

  it("scanner finds the word where it is allowed (model prompts are not user-facing)", () => {
    expect(userFacingText("src/lib/ai/prompts/tasks.ts").some((text) => /\bdraft/i.test(text))).toBe(true);
  });

  it("allows the words only in the Terms, the Privacy Policy and the chat footer", () => {
    // The legal texts live outside the scanned copy files on purpose.
    expect(COPY_FILES.some((f) => f.replace(/\\/g, "/").includes("lib/legal/"))).toBe(false);
    const legal = readFileSync("src/lib/legal/drafts.ts", "utf8");
    expect(legal).toMatch(/artificial intelligence/i);
    expect(legal).toMatch(/\bdraft/i);
    expect(CHAT_COPY.footer).toBe("Automated help. It can make mistakes.");
    const chatText = userFacingText("src/lib/copy/chat.ts").join(" ");
    expect(chatText).not.toMatch(/\b(AI|artificial intelligence|language model|LLM|GPT|Claude|Anthropic|OpenAI)\b/);
    for (const file of ["src/components/chat/chat-widget.tsx", "src/components/chat/chat-parts.tsx", "src/components/acceptance-gate.tsx", "src/components/legal-page.tsx"]) {
      expect(userFacingText(file).filter((t) => /\bdraft/i.test(t)), file).toEqual([]);
    }
  });

  it("uses the one disclosure line", () => {
    expect(OUTPUT_COPY.disclosure).toBe("Prepared automatically from your selected sources. Review before use.");
  });

  it("calls the per-request field 'Optional instructions'", () => {
    expect(NEXT_STEP_COPY.instructionsToggle).toBe("Optional instructions");
  });
});

describe("coins appear only in the header meter", () => {
  it("no longer exports cost labels", () => {
    expect(COINS_COPY).not.toHaveProperty("usesAbout");
    expect(COINS_COPY).not.toHaveProperty("usesBetween");
    expect(UPLOADS_COPY).not.toHaveProperty("costNote");
    expect(UPLOADS_COPY).not.toHaveProperty("coinsUsed");
    expect(OUTPUT_COPY).not.toHaveProperty("page");
  });

  it("keeps blocked messages free of numbers", () => {
    const messages = [
      COINS_COPY.reasonShort,
      ...Object.values(UPGRADE_COPY.reasons),
      ...Object.values(COINS_COPY.reasons),
    ].filter((m): m is string => typeof m === "string");
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) expect(message).not.toMatch(/\d/);
  });

  it("shows coin amounts only on the Step 2 option cards, not in other action components", () => {
    for (const file of COMPONENTS.filter((f) => !f.endsWith("/next-step-bar.tsx"))) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/price\.coins|\.coins\}|usesAbout|costNote|coinsUsed/);
    }
    expect(NEXT_STEP_COPY.costNote).toBe("Cost shown before you start");
    expect(NEXT_STEP_COPY.coins(1200)).toBe("1,200 coins");
  });

  it("offers APA first and labels the export default by the page's style", () => {
    expect(Object.keys(EXPORT_COPY.styles)[0]).toBe("apa");
    expect(OUTPUT_COPY.styles).toEqual({ apa: "APA", harvard: "Harvard", mla: "MLA", chicago: "Chicago", vancouver: "Vancouver", ieee: "IEEE", unizik: "Unizik" });
    expect(IT_REPORT_COPY.detailsButton).toBe("Project details");
  });
});
