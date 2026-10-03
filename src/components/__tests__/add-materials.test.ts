import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { AddMaterialsButton, AddMaterialsContent, acceptedSummary } from "../add-materials-dialog";

const config = { kinds: ["pdf", "docx", "image"] as const, maxFileBytes: 20 * 1024 * 1024, maxImageBytes: 5 * 1024 * 1024 };
const noop = () => {};
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/'/g, "&#x27;");

describe("'+' add materials", () => {
  it("has the exact dialog title and body", () => {
    expect(UPLOADS_COPY.addDialogTitle).toBe("Add materials to this project");
    expect(UPLOADS_COPY.addDialogBody).toBe(
      "You are about to upload files related to this project, such as your results, logbook pages, notes or reference documents. They stay private to your account. Your files are used together with your selected papers when writing.",
    );
  });

  it("shows the title, body, the plan's accepted types and Choose files / Cancel", () => {
    const html = renderToStaticMarkup(
      createElement(AddMaterialsContent, { titleId: "t", config: { ...config, kinds: [...config.kinds] }, configured: true, onClose: noop, onChoose: noop }),
    );
    const accepted = acceptedSummary({ ...config, kinds: [...config.kinds] });
    expect(html).toContain(UPLOADS_COPY.addDialogTitle);
    expect(html).toContain(escape(UPLOADS_COPY.addDialogBody));
    expect(html).toContain(escape(accepted.types));
    expect(html).toContain(UPLOADS_COPY.addDialogChoose);
    expect(html).toContain(`>${UPLOADS_COPY.cancel}<`);
    expect(html).not.toMatch(/coin/i);
  });

  it("explains that storage is not set up instead of offering Choose files", () => {
    const html = renderToStaticMarkup(
      createElement(AddMaterialsContent, { titleId: "t", config: { ...config, kinds: [...config.kinds] }, configured: false, onClose: noop, onChoose: noop }),
    );
    expect(html).toContain(escape(UPLOADS_COPY.notSetUp));
    expect(html).not.toContain(UPLOADS_COPY.addDialogChoose);
  });

  it("renders the '+' as a dialog trigger, with a lock on Free", () => {
    const paid = renderToStaticMarkup(createElement(AddMaterialsButton, { enabled: true, onClick: noop }));
    expect(paid).toContain(`aria-label="${UPLOADS_COPY.addMaterials}"`);
    expect(paid).toContain('aria-haspopup="dialog"');
    expect(paid).not.toContain("data-locked");
    const free = renderToStaticMarkup(createElement(AddMaterialsButton, { enabled: false, onClick: noop }));
    expect(free).toContain('data-locked="true"');
  });
});
