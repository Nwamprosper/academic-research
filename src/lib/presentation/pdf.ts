import "server-only";
import type { PptxFigure } from "./pptx";
import { DEFAULT_SLIDE_STYLE, type Deck } from "./schema";
import { SLIDE_THEMES, slidePlaces } from "./theme";

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Standalone HTML for a stored deck: one 16:9 page (13.333 × 7.5 in) per slide, in the deck's style, with
 * uploaded figures on their own slides before the sources slide. Printed to PDF by `renderSlidesPdf`.
 */
export function buildSlidesHtml(deck: Deck, meta: { watermark?: string } = {}, figures: PptxFigure[] = []): string {
  const style = deck.style ?? DEFAULT_SLIDE_STYLE;
  const studio = style === "studio";
  const theme = SLIDE_THEMES[style];
  const places = slidePlaces(deck, theme);
  const total = deck.slides.length + figures.length;
  const end = deck.slides.findIndex((s) => s.kind === "source" || s.kind === "closing");
  const figuresAt = end < 0 ? deck.slides.length : end;

  const footer = (n: number, left = "0.7in") =>
    `<div class="foot" style="left:${left}"><span>${esc(deck.title)}</span><span>${n} / ${total}</span></div>${meta.watermark ? `<div class="mark">${esc(meta.watermark)}</div>` : ""}`;
  const list = (items: string[], size: number) => `<ul style="font-size:${size}pt">${items.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`;

  const pages: string[] = [];
  const addFigures = () =>
    figures.forEach((figure) => {
      const n = pages.length + 1;
      pages.push(
        `<section class="slide"><div class="fig"><img src="data:${figure.mediaType};base64,${Buffer.from(figure.data).toString("base64")}" alt=""></div>` +
          `<p class="cap">${esc(figure.caption)}</p>${footer(n)}</section>`,
      );
    });

  deck.slides.forEach((s, i) => {
    if (i === figuresAt) addFigures();
    const n = pages.length + 1;
    const place = places[i];
    if (s.kind === "title" || s.kind === "closing") {
      const closing = s.kind === "closing";
      pages.push(
        `<section class="slide cover" style="background:#${theme.coverBg};color:#${theme.coverInk}">` +
          (studio ? theme.tones.map((t, k) => `<i class="dot" style="background:#${t};width:${3.4 - k * 0.5}in;height:${3.4 - k * 0.5}in;left:${8.93 + k * 0.75}in;top:${-0.9 + k * 1.55}in"></i>`).join("") : "") +
          `<div class="cover-text" style="width:${studio ? 8.9 : 11.9}in"><h1 style="font-size:${closing ? 48 : 42}pt">${esc(s.title)}</h1>` +
          (s.subtitle ? `<h2 style="color:#${theme.coverMuted}">${esc(s.subtitle)}</h2>` : "") +
          (!closing && s.bullets.length ? `<p>${s.bullets.map(esc).join("<br>")}</p>` : "") +
          `</div>${meta.watermark ? `<div class="mark">${esc(meta.watermark)}</div>` : ""}</section>`,
      );
      return;
    }
    const size = s.kind === "source" ? 18 : 22;
    if (studio && place.opensPart) {
      pages.push(
        `<section class="slide"><div class="panel" style="background:#${place.tone}"><b>${String(place.part).padStart(2, "0")}</b></div>` +
          `<div class="body" style="left:3.7in"><h3 style="color:#${place.tone}">${esc(s.title)}</h3><hr style="background:#${place.tone}">${list(s.bullets, size)}</div>${footer(n, "3.7in")}</section>`,
      );
      return;
    }
    const tone = studio ? place.tone : theme.ink;
    pages.push(
      `<section class="slide">${studio ? `<div class="bar" style="background:#${tone}"></div>` : ""}` +
        `<div class="body" style="left:0.7in"><h3 style="color:#${theme.ink}">${esc(s.title)}</h3><hr style="background:#${tone}">${list(s.bullets, size)}</div>${footer(n)}</section>`,
    );
  });
  if (figuresAt === deck.slides.length) addFigures();

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(deck.title)}</title><style>
@page{size:13.333in 7.5in;margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:${theme.font},Calibri,Arial,Helvetica,sans-serif;color:#${theme.ink}}
.slide{position:relative;width:13.333in;height:7.5in;overflow:hidden;background:#fff;page-break-after:always;break-after:page}
.slide:last-child{page-break-after:auto;break-after:auto}
.cover-text{position:absolute;left:0.7in;top:1.2in}
.cover h1{margin:0 0 .3in;line-height:1.1}
.cover h2{margin:0 0 .4in;font-size:22pt;font-weight:400}
.cover p{margin:0;font-size:20pt;line-height:1.4}
.dot{position:absolute;border-radius:50%;opacity:.85}
.panel{position:absolute;left:0;top:0;width:3.1in;height:7.5in;color:#fff;padding:.6in .45in}
.panel b{font-size:72pt}
.bar{position:absolute;left:0;top:0;width:100%;height:.18in}
.body{position:absolute;top:.5in;right:.7in;bottom:.85in}
.body h3{margin:0;height:1.1in;display:flex;align-items:flex-end;font-size:32pt;line-height:1.15;overflow:hidden}
.body hr{border:0;width:1.1in;height:.07in;margin:.2in 0 .3in}
.body ul{margin:0;padding-left:.3in;line-height:1.3}
.body li{margin-bottom:.14in}
.fig{position:absolute;left:.7in;right:.7in;top:.5in;height:5.4in;display:flex;align-items:center;justify-content:center}
.fig img{max-width:100%;max-height:100%}
.cap{position:absolute;left:.7in;right:.7in;top:6.05in;margin:0;text-align:center;font-size:16pt}
.foot{position:absolute;right:.7in;bottom:.45in;display:flex;justify-content:space-between;font-size:11pt;color:#${theme.muted}}
.mark{position:absolute;left:.7in;right:.7in;bottom:.15in;text-align:center;font-size:10pt;color:#8C8C8C}
</style></head><body>${pages.join("")}</body></html>`;
}
