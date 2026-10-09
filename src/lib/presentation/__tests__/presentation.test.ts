import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { TASK_ROUTES } from "@/lib/ai/models";
import { ACTION_COST_DEFAULTS, PLAN_DEFAULTS } from "@/lib/billing/defaults";
import { buildPptx } from "../pptx";
import {
  assembleDeck,
  cleanSlideText,
  DEFAULT_SLIDE_STYLE,
  isSlideStyle,
  parseDeck,
  parsePresentationOutput,
  pptxFileName,
  presentationOutputSchema,
} from "../schema";
import { SLIDE_THEMES, slidePlaces } from "../theme";

const OUTPUT = {
  title: "Malaria in pregnancy",
  subtitle: "Findings from a clinic study",
  slides: [
    { title: "Background", bullets: ["Malaria remains common [F1:c0]", "**Pregnant women** are at risk"], notes: "Introduce the problem." },
    { title: "Methods", bullets: ["Cross-sectional design", "200 women", "Questionnaires", "Blood tests", "Clinic records", "Interviews", "Extra point"], notes: "" },
  ],
};

describe("presentation output", () => {
  it("accepts valid JSON (also inside a code fence) and rejects anything else", () => {
    expect(parsePresentationOutput(JSON.stringify(OUTPUT))).toMatchObject({ title: "Malaria in pregnancy" });
    expect(parsePresentationOutput("```json\n" + JSON.stringify(OUTPUT) + "\n```")).not.toBeNull();
    expect(parsePresentationOutput("Here are your slides")).toBeNull();
    expect(parsePresentationOutput(JSON.stringify({ title: "x", subtitle: "", slides: [] }))).toBeNull();
    expect(parsePresentationOutput(JSON.stringify({ title: "x", subtitle: "", slides: [{ title: "a", bullets: [], notes: "" }] }))).toBeNull();
    expect(presentationOutputSchema.safeParse(OUTPUT).success).toBe(true);
  });

  it("assembles title, content, source and closing slides with placeholders and capped bullets", () => {
    const deck = assembleDeck(parsePresentationOutput(JSON.stringify(OUTPUT))!, { sources: ["clinic-study.docx"] });
    expect(deck.slides.map((s) => s.kind)).toEqual(["title", "content", "content", "source", "closing"]);
    expect(deck.slides[0]).toMatchObject({ title: "Malaria in pregnancy", bullets: ["[Presenter name]", "[Name of institution]"] });
    expect(deck.slides[1].bullets).toEqual(["Malaria remains common", "Pregnant women are at risk"]);
    expect(deck.slides[2].bullets).toHaveLength(6);
    expect(deck.slides[3]).toMatchObject({ title: "Source", bullets: ["Unpublished document: clinic-study.docx"] });
    expect(deck.slides[4]).toMatchObject({ title: "Thank you", subtitle: "Questions and discussion" });

    const named = assembleDeck(OUTPUT, { presenter: "Ada Obi", institution: "University of Lagos", sources: [] });
    expect(named.slides[0].bullets).toEqual(["Ada Obi", "University of Lagos"]);
  });

  it("round-trips the stored deck and refuses other content", () => {
    const deck = assembleDeck(OUTPUT, { sources: ["a.pdf"] });
    expect(parseDeck(JSON.stringify(deck))).toEqual(deck);
    expect(parseDeck("## Literature review")).toBeNull();
    expect(parseDeck(null)).toBeNull();
  });

  it("cleans slide text and builds safe file names", () => {
    expect(cleanSlideText("- **Key** point [P1:c2, p. 3]")).toBe("Key point");
    expect(pptxFileName("Malaria in pregnancy: a study / 2026")).toBe("Malaria-in-pregnancy-a-study-2026.pptx");
    expect(pptxFileName("Ünïcödé")).toBe("Unicode.pptx");
    expect(pptxFileName("???")).toBe("presentation.pptx");
  });

    it("is routed to Sonnet, costs 400 coins and is open to Free for one short deck", () => {
      expect(TASK_ROUTES.presentation.tier).toBe("sonnet");
      expect(ACTION_COST_DEFAULTS.presentation).toBe(400);
      expect(PLAN_DEFAULTS.paid.documentKinds).toContain("presentation");
      expect(PLAN_DEFAULTS.free.documentKinds).toContain("presentation");
  });
});

describe("PowerPoint file", () => {
  it("writes a real .pptx with one slide per deck slide and speaker notes", async () => {
    const deck = assembleDeck(OUTPUT, { presenter: "Ada Obi", sources: ["clinic-study.docx"] });
    const buffer = await buildPptx(deck, { author: "Ada Obi" });
    expect(buffer.subarray(0, 2).toString("latin1")).toBe("PK");
    const zip = await JSZip.loadAsync(buffer);
    const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
    expect(slides).toHaveLength(deck.slides.length);
    const notes = Object.keys(zip.files).filter((name) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(name));
    expect(notes.length).toBeGreaterThan(0);
    const second = await zip.file("ppt/slides/slide2.xml")!.async("string");
    expect(second).toContain("Background");
    expect(second).toContain("Malaria remains common");
  });

  it("adds a slide per uploaded figure, with its caption, before the sources slide", async () => {
    const deck = assembleDeck(OUTPUT, { presenter: "Ada Obi", sources: ["clinic-study.docx"] });
    const png = new Uint8Array(
      Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
    );
    const buffer = await buildPptx(deck, {}, [{ caption: "Figure 1: Clinic entrance. Source: Ada Obi, 2026.", data: png, mediaType: "image/png", width: 1, height: 1 }]);
    const zip = await JSZip.loadAsync(buffer);
    const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
    expect(slides).toHaveLength(deck.slides.length + 1);
    const sourceAt = deck.slides.findIndex((s) => s.kind === "source");
    const figureSlide = await zip.file(`ppt/slides/slide${sourceAt + 1}.xml`)!.async("string");
    expect(figureSlide).toContain("Figure 1: Clinic entrance. Source: Ada Obi, 2026.");
    expect(Object.keys(zip.files).some((name) => /^ppt\/media\/image/.test(name))).toBe(true);
  });

  it("draws Ink in black, white and grey only, and Studio with a tone per part of the talk", async () => {
    const many = { ...OUTPUT, slides: Array.from({ length: 9 }, (_, i) => ({ title: `Point ${i + 1}`, bullets: ["Text"], notes: "" })) };
    const colours = async (style: "ink" | "studio") => {
      const zip = await JSZip.loadAsync(await buildPptx(assembleDeck(many, { sources: ["a.pdf"], style })));
      const xml = await Promise.all(
        Object.keys(zip.files)
          .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
          .map((name) => zip.file(name)!.async("string")),
      );
      return new Set([...xml.join("").matchAll(/srgbClr val="([0-9A-F]{6})"/gi)].map((m) => m[1].toUpperCase()));
    };
    const ink = await colours("ink");
    for (const c of ink) {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
      expect(r === g && g === b).toBe(true);
    }
    const studio = await colours("studio");
    for (const tone of SLIDE_THEMES.studio.tones) expect(studio).toContain(tone);
  });
});

describe("slide styles", () => {
  it("defaults to Studio, keeps the choice in the stored deck, and reads older decks as Studio", () => {
    expect(DEFAULT_SLIDE_STYLE).toBe("studio");
    expect(assembleDeck(OUTPUT, { sources: [] }).style).toBe("studio");
    const ink = assembleDeck(OUTPUT, { sources: [], style: "ink" });
    expect(parseDeck(JSON.stringify(ink))?.style).toBe("ink");
    const older = { ...ink, style: undefined };
    expect(parseDeck(JSON.stringify(older))?.style).toBeUndefined();
    expect(isSlideStyle("studio") && isSlideStyle("ink") && !isSlideStyle("neon")).toBe(true);
  });

  it("splits the content into parts, each opening with a section break", () => {
    const deck = assembleDeck(
      { ...OUTPUT, slides: Array.from({ length: 9 }, (_, i) => ({ title: `Point ${i + 1}`, bullets: ["Text"], notes: "" })) },
      { sources: [] },
    );
    const places = slidePlaces(deck, SLIDE_THEMES.studio);
    const content = places.filter((_, i) => deck.slides[i].kind === "content");
    expect(new Set(content.map((p) => p.part))).toEqual(new Set([1, 2, 3]));
    expect(content.filter((p) => p.opensPart)).toHaveLength(3);
    expect(places[0]).toMatchObject({ part: 0, opensPart: false });
  });
});
