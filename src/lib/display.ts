/**
 * Text size preference, stored in localStorage and mirrored as `data-size` on <html>.
 * The typeface follows the size (see globals.css): small → serif, default → sans, large → modern.
 */

export const TEXT_SIZES = [
  { id: "sm", label: "Small", font: "Serif" },
  { id: "md", label: "Default", font: "Sans-serif" },
  { id: "lg", label: "Large", font: "Modern" },
  { id: "xl", label: "Extra large", font: "Modern" },
] as const;

export type TextSize = (typeof TEXT_SIZES)[number]["id"];

export const DEFAULT_TEXT_SIZE: TextSize = "md";

const SIZE_KEY = "textSize";
/** Removed preference (fonts used to be picked separately); cleared when found. */
const LEGACY_FONT_KEY = "font";

/** Runs before first paint (inlined in <head>); keep in sync with the ids above. */
export const displayScript = `(function(){try{var s=localStorage.getItem("${SIZE_KEY}");if(["sm","md","lg","xl"].indexOf(s)>=0)document.documentElement.setAttribute("data-size",s)}catch(e){}})()`;

export function storedTextSize(): TextSize {
  try {
    const value = localStorage.getItem(SIZE_KEY);
    return TEXT_SIZES.some((option) => option.id === value) ? (value as TextSize) : DEFAULT_TEXT_SIZE;
  } catch {
    return DEFAULT_TEXT_SIZE;
  }
}

export function applyTextSize(size: TextSize) {
  document.documentElement.setAttribute("data-size", size);
}

export function forgetLegacyFont() {
  try {
    localStorage.removeItem(LEGACY_FONT_KEY);
  } catch {}
  document.documentElement.removeAttribute("data-font");
}

export function saveTextSize(size: TextSize) {
  try {
    localStorage.setItem(SIZE_KEY, size);
  } catch {}
  applyTextSize(size);
}
