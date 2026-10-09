import { HELP_COPY } from "@/lib/copy/help";
import type { SocialHandle } from "@/lib/feedback/config-schema";
import { cx } from "./ui";

const S = HELP_COPY.social;

/** Official Libresci handles from the admin settings; each opens in a new tab. Nothing renders without handles. */
export function SocialLinks({ handles, variant }: { handles: SocialHandle[]; variant: "block" | "footer" }) {
  if (handles.length === 0) return null;
  const links = (
    <ul className={cx("flex flex-wrap", variant === "block" ? "mt-3 gap-2" : "gap-x-4 gap-y-1")}>
      {handles.map((h) => {
        const platform = S.platforms[h.platform] ?? h.platform;
        return (
          <li key={h.platform}>
            <a
              href={h.url}
              target="_blank"
              rel="noopener"
              aria-label={S.opens(platform, h.handle)}
              className={
                variant === "block"
                  ? "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent"
                  : "hover:text-ink hover:underline"
              }
            >
              {platform}
              {variant === "block" && <span className="font-normal text-muted">{h.handle}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
  if (variant === "footer") {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="font-semibold">{S.footer}</span>
        {links}
      </div>
    );
  }
  return (
    <section className="mt-10 rounded-xl border border-line bg-surface p-5" aria-labelledby="social-title">
      <h2 id="social-title" className="text-lg font-bold tracking-tight text-ink">
        {S.title}
      </h2>
      <p className="mt-1 text-sm text-muted">{S.body}</p>
      {links}
    </section>
  );
}
