const ADDRESS = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

/** True for `name@host.tld` or `Name <name@host.tld>`; Resend refuses anything else as a sender. */
export function validSender(from: string | undefined): boolean {
  const value = from?.trim() ?? "";
  const angle = /^[^<>]*<([^<>]+)>$/.exec(value);
  return ADDRESS.test(angle ? angle[1].trim() : value);
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A simple responsive HTML version of a plain-text email: paragraphs kept, the first link turned into a
 * button, other links clickable. The plain text is still sent alongside it.
 */
export function textToHtml(text: string): string {
  const url = /https?:\/\/[^\s<>"]+/;
  const first = url.exec(text)?.[0];
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .map((p) => {
      const safe = escapeHtml(p).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#1d4ed8;word-break:break-all">${u}</a>`);
      return `<p style="margin:0 0 16px;line-height:1.55">${safe.replace(/\n/g, "<br>")}</p>`;
    })
    .join("");
  const button = first
    ? `<p style="margin:8px 0 24px"><a href="${escapeHtml(first)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">Open link</a></p>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f4f5f7"><div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#ffffff;border-radius:12px;padding:24px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:16px;color:#111827"><p style="margin:0 0 20px;font-size:18px;font-weight:700">Libresci</p>${paragraphs}${button}</div></div></body></html>`;
}
