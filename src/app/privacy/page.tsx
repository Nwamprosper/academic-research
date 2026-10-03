import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { PRIVACY_COPY } from "@/lib/copy/uploads";

export const metadata: Metadata = { title: PRIVACY_COPY.title };

/** Public privacy notice: who processes uploaded content and how long files are kept. */
export default function PrivacyPage() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-3xl px-6 pb-16 pt-6">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{PRIVACY_COPY.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">{PRIVACY_COPY.intro}</p>
        {PRIVACY_COPY.sections.map((section) => (
          <section key={section.heading} className="mt-8">
            <h2 className="text-base font-semibold text-ink">{section.heading}</h2>
            <div className="mt-2 space-y-3">
              {section.body.map((paragraph) => (
                <p key={paragraph} className="text-sm leading-relaxed text-ink">
                  {paragraph}
                </p>
              ))}
            </div>
          </section>
        ))}
        <p className="mt-10 text-xs text-faint">{PRIVACY_COPY.updated}</p>
      </main>
    </div>
  );
}
