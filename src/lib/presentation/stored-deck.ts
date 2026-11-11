/**
 * The stored form of a designed deck (`Generation.content`, JSON). Images are not stored: each slide keeps the
 * ids of the document's images, and the file is read again when the deck is downloaded, so the file is the one
 * place the pictures live. Client-safe (the output page previews it).
 */
import { LAYOUT_IDS, type DeckImage, type LayoutSlide } from "./layout-types";
import type { GenerationNote } from "./plan";

/** A slide as stored: pictures are references (id, size, caption) without their bytes. */
export type StoredImage = Pick<DeckImage, "id" | "width" | "height" | "caption">;

type Strip<T> = T extends DeckImage ? StoredImage : T extends DeckImage[] ? StoredImage[] : T;
export type StoredSlide = { [K in keyof LayoutSlide]: Strip<LayoutSlide[K]> } extends infer S ? S : never;

export type StoredDeck = {
  version: 2;
  designed: true;
  title: string;
  /** The uploaded file the deck was built from. */
  fileId: string;
  slides: StoredSlide[];
  note: GenerationNote;
};

const ref = (i: DeckImage): StoredImage => ({ id: i.id, width: i.width, height: i.height, ...(i.caption ? { caption: i.caption } : {}) });

/** Layout slides to their stored form: image bytes replaced by references. */
export function dehydrateSlides(slides: LayoutSlide[]): StoredSlide[] {
  return slides.map((s) => {
    if (s.layout === "split" || s.layout === "gallery") return { ...s, images: s.images.map(ref) } as unknown as StoredSlide;
    if (s.layout === "full-photo" || s.layout === "diagram") return { ...s, image: ref(s.image) } as unknown as StoredSlide;
    return s as unknown as StoredSlide;
  });
}

/** Stored slides back to layout slides, with the bytes from `images`. Slides whose pictures are gone become text or are dropped. */
export function hydrateSlides(stored: StoredSlide[], images: DeckImage[]): { slides: LayoutSlide[]; missing: number } {
  const byId = new Map(images.map((i) => [i.id, i]));
  let missing = 0;
  const back = (r: StoredImage): DeckImage | null => {
    const found = byId.get(r.id);
    if (!found) {
      missing++;
      return null;
    }
    return r.caption ? { ...found, caption: r.caption } : found;
  };
  const slides: LayoutSlide[] = [];
  for (const raw of stored as unknown as Record<string, unknown>[]) {
    const s = raw as unknown as LayoutSlide & { images?: StoredImage[]; image?: StoredImage };
    if (s.layout === "split" || s.layout === "gallery") {
      const found = (s.images as unknown as StoredImage[]).map(back).filter((i): i is DeckImage => i !== null);
      if (s.layout === "split" && found.length) slides.push({ ...s, images: found });
      else if (s.layout === "split") slides.push({ layout: "text", title: s.title, paragraphs: s.paragraphs, notes: s.notes, sources: s.sources });
      else if (found.length >= 2) slides.push({ ...s, images: found });
      else if (found.length === 1) slides.push({ layout: "diagram", title: s.title, image: found[0], ...(found[0].caption ? { caption: found[0].caption } : {}), notes: s.notes, sources: s.sources });
    } else if (s.layout === "full-photo" || s.layout === "diagram") {
      const image = back(s.image as unknown as StoredImage);
      if (image) slides.push({ ...s, image });
    } else slides.push(s);
  }
  return { slides, missing };
}

/** Reads stored content; null when it is not a designed deck (an earlier bullet deck, or damaged JSON). */
export function parseStoredDeck(content: string | null | undefined): StoredDeck | null {
  if (!content) return null;
  try {
    const raw = JSON.parse(content) as Partial<StoredDeck> | null;
    if (!raw || raw.version !== 2 || raw.designed !== true || typeof raw.title !== "string" || typeof raw.fileId !== "string" || !Array.isArray(raw.slides)) return null;
    const known = new Set<string>(LAYOUT_IDS);
    if (!raw.slides.every((s) => s && typeof s === "object" && known.has((s as { layout?: string }).layout ?? ""))) return null;
    return { ...(raw as StoredDeck), note: raw.note ?? { structure: "", assumptions: [], imagesUsed: [], imagesSkipped: [], removed: [] } };
  } catch {
    return null;
  }
}

/** The text of one slide, for the preview and for copying. */
export function slideTexts(s: StoredSlide): string[] {
  const x = s as unknown as LayoutSlide & { image?: StoredImage; images?: StoredImage[] };
  switch (x.layout) {
    case "cover": return [x.title, x.subtitle ?? ""].filter(Boolean);
    case "text": return x.paragraphs;
    case "split": return x.paragraphs;
    case "cards": return x.cards.map((c) => `${c.heading}: ${c.body}`);
    case "process": return x.steps.map((st, i) => `${i + 1}. ${st.heading}${st.body ? ` — ${st.body}` : ""}`);
    case "table": return [x.header.join(" | "), ...x.rows.map((r) => r.join(" | "))];
    case "closing": return [x.subtitle ?? ""].filter(Boolean);
    default: return [];
  }
}

/** Captions of the pictures on a slide (the preview shows these instead of the pictures). */
export function slideImageCaptions(s: StoredSlide): string[] {
  const x = s as unknown as { image?: StoredImage; images?: StoredImage[] };
  const all = x.images ?? (x.image ? [x.image] : []);
  return all.map((i) => i.caption || "Image from the document");
}
