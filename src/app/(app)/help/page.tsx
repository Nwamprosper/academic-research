import Link from "next/link";
import { CapabilityExplorer } from "@/components/help/capability-explorer";
import { HelpSearch } from "@/components/help/help-search";
import { SiteBanner } from "@/components/site-banner";
import { getActiveBanner } from "@/lib/banner";
import { getPackages, getPricing } from "@/lib/billing/config";
import { formatMoney, formatResetDate } from "@/lib/billing/format";
import { HELP_COPY } from "@/lib/copy/help";
import { packageName } from "@/lib/copy/billing";
import { fillFacts, loadHelpFacts } from "@/lib/help/facts";
import { activeLegal, publishedFaq, searchHelp } from "@/lib/help/service";
import { LEGAL_TITLES } from "@/lib/legal/drafts";
import { SocialLinks } from "@/components/social-links";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label, Textarea } from "@/components/ui";
import { privateCommentAction } from "@/lib/actions/help";
import { getFeedbackConfig } from "@/lib/feedback/config";
import { isEnabled } from "@/lib/flags";
import { getCurrentUser } from "@/lib/session";
import { COMMENT_KINDS, COMMENT_MAX, COMMENT_MIN } from "@/lib/support/comment";
import { hoursLabel, supportOnline } from "@/lib/support/hours";

export const metadata = { title: HELP_COPY.title };

const H = HELP_COPY;

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-10">
      <h2 className="text-lg font-bold tracking-tight text-ink">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const QUICK_ANSWERS = 5;

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ q?: string; comment?: string }> }) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 120);
  const [facts, results, banner, faq, packages, pricing, legal, feedback, chatOn, user] = await Promise.all([
    loadHelpFacts(),
    q ? searchHelp(q) : null,
    getActiveBanner(),
    q ? [] : publishedFaq(QUICK_ANSWERS),
    getPackages(),
    getPricing(),
    activeLegal(),
    getFeedbackConfig(),
    isEnabled("chatAssistant"),
    getCurrentUser(),
  ]);
  const f = (s: string) => fillFacts(s, { ...facts, slaPayment: String(pricing.supportSlaPaymentHours), slaOther: String(pricing.supportSlaOtherHours) });
  const plans = packages.filter((p) => p.kind === "package" && p.currency === "NGN" && p.active);
  const online = chatOn && supportOnline(feedback.supportHours, new Date());
  const commentResult = params.comment ? (H.privateComment.results[params.comment] ?? null) : null;

  const talkCard = (
    <Section title={H.talk.title} id="talk">
      <div className="rounded-xl border border-line bg-surface p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span className={online ? "size-2 rounded-full bg-oa" : "size-2 rounded-full bg-line-strong"} aria-hidden />
          {online ? H.talk.online : H.talk.offline}
        </p>
        <p className="mt-1 text-sm text-muted">{H.talk.hours(hoursLabel(feedback.supportHours))}</p>
        {!online && <p className="mt-1 text-sm text-muted">{H.talk.offlineBody}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {online ? (
            <Link href="/help?chat=1&person=1" className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent">
              {H.talk.person}
            </Link>
          ) : (
            <Link href="#private-comment" className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent">
              {H.talk.leaveMessage}
            </Link>
          )}
          {chatOn && !online && (
            <Link href="/help?chat=1" className="rounded-lg border border-line px-3 py-2.5 text-sm font-semibold text-ink">
              {H.chat}
            </Link>
          )}
          <Link href="/help/contact" className="rounded-lg border border-line px-3 py-2.5 text-sm font-semibold text-ink">
            {H.contact}
          </Link>
        </div>
        <p className="mt-3 text-xs text-muted">{f(H.talk.replies)}</p>
      </div>
    </Section>
  );

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      {/* 1. Hero with search */}
      <section className="rounded-2xl bg-accent-soft px-5 py-8 sm:px-8">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{H.hero.title}</h1>
        <p className="mt-1 text-sm text-muted">{H.hero.body}</p>
        <div className="mt-4">
          <HelpSearch initial={q} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {H.hero.quick.map((b) => (
            <Link key={b.href} href={b.href} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent">
              {b.label}
            </Link>
          ))}
        </div>
      </section>

      {results ? (
        <>
        <Section title={H.search.title(q)}>
          {results.articles.length === 0 && results.faq.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-5">
              <p className="text-sm font-semibold text-ink">{H.search.none(q)}</p>
              <p className="mt-1 text-sm text-muted">{H.search.noneBody}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/help?chat=1" className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent">
                  {H.chat}
                </Link>
                <Link href="/help/contact" className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink">
                  {H.contact}
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {results.articles.length > 0 && (
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {results.articles.map((a) => (
                    <li key={a.slug}>
                      <Link href={`/help/guides/${a.slug}`} className="block px-4 py-3 hover:bg-sunken">
                        <span className="block text-sm font-semibold text-ink">{a.title}</span>
                        <span className="block text-xs text-muted">{a.answer}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {results.faq.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-muted">{H.search.faq}</h3>
                  <dl className="mt-2 space-y-3">
                    {results.faq.map((x) => (
                      <div key={x.id}>
                        <dt className="text-sm font-semibold text-ink">{x.question}</dt>
                        <dd className="text-sm text-muted">{x.answer}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          )}
        </Section>
        {talkCard}
        </>
      ) : (
        <>
          {/* 2. Known issues */}
          {banner && (
            <div className="mt-6 overflow-hidden rounded-xl">
              <SiteBanner banner={banner} />
            </div>
          )}

          {/* Quick answers, then a person */}
          {faq.length > 0 && (
            <Section title={H.quickTitle} id="faq">
              <div className="divide-y divide-line rounded-xl border border-line bg-surface">
                {faq.map((x) => (
                  <details key={x.id} className="group px-4 py-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-ink">
                      {x.question}
                      <span className="text-faint transition-transform group-open:rotate-45" aria-hidden>
                        +
                      </span>
                    </summary>
                    <p className="mt-2 text-sm text-muted">{x.answer}</p>
                  </details>
                ))}
              </div>
              <Link href="/help/guides#faq" className="mt-3 inline-block text-sm font-semibold text-accent-ink hover:underline">
                {H.faqAll}
              </Link>
            </Section>
          )}
          {talkCard}

          {/* 3. Task cards */}
          <Section title={H.tasksTitle}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {H.tasks.map((t) => (
                <Link key={t.href} href={t.href} className="rounded-xl border border-line bg-surface p-4 transition-colors hover:border-accent">
                  <span className="block text-sm font-semibold text-ink">{t.title}</span>
                  <span className="mt-1 block text-xs text-muted">{f(t.body)}</span>
                </Link>
              ))}
            </div>
          </Section>

          {/* 4. Capability explorer */}
          <Section title={H.capabilitiesTitle}>
            <CapabilityExplorer capabilities={H.capabilities.map((c) => ({ ...c, items: c.items.map(f) }))} />
            <Link href="/help/capabilities" className="mt-3 inline-block text-sm font-semibold text-accent-ink hover:underline">
              {H.capabilitiesMore}
            </Link>
          </Section>

          {/* 5. Why */}
          <Section title={H.whyTitle}>
            <ul className="space-y-3">
              {H.why.map((w) => (
                <li key={w.title} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-hidden />
                  <span>
                    <span className="block text-sm font-semibold text-ink">{w.title}</span>
                    <span className="block text-sm text-muted">{w.body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>

          {/* 6. Stepper */}
          <Section title={H.stepsTitle}>
            <ol className="grid gap-3 sm:grid-cols-5">
              {H.steps.map((s, i) => (
                <li key={s.title} className="rounded-xl border border-line bg-surface p-3">
                  <span className="grid size-6 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent">{i + 1}</span>
                  <span className="mt-2 block text-sm font-semibold text-ink">{s.title}</span>
                  <span className="block text-xs text-muted">{s.body}</span>
                </li>
              ))}
            </ol>
          </Section>

          {/* 7. Plans and coins */}
          <Section title={H.plansTitle}>
            <p className="text-sm text-muted">{H.plansBody}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {plans.map((p) => (
                <div key={p.id} className="rounded-xl border border-line bg-surface p-4">
                  <span className="block text-sm font-semibold text-ink">{packageName(p.id)}</span>
                  <span className="mt-1 block text-lg font-bold text-ink">{formatMoney(p.priceMinor, p.currency)}</span>
                  <span className="block text-xs text-muted">{p.coins.toLocaleString("en-GB")} coins</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted">{f(H.plansFree)}</p>
            <Link href="/pricing" className="mt-2 inline-block text-sm font-semibold text-accent-ink hover:underline">
              {H.plansLink}
            </Link>
          </Section>

          {/* 8. Personas */}
          <Section title={H.personasTitle}>
            <div className="grid gap-3 sm:grid-cols-2">
              {H.personas.map((p) => (
                <div key={p.title} className="rounded-xl border border-line bg-surface p-4">
                  <span className="block text-sm font-semibold text-ink">{p.title}</span>
                  <span className="mt-1 block text-sm text-muted">{p.body}</span>
                </div>
              ))}
            </div>
          </Section>

          {/* 9. What it does not do */}
          <Section title={H.notTitle}>
            <ul className="list-disc space-y-1.5 rounded-xl border border-line bg-sunken p-4 pl-9 text-sm text-ink">
              {H.not.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Section>

        </>
      )}

      {/* 11. Private comment (also the offline message form) */}
      <Section title={H.privateComment.title} id="private-comment">
        <form action={privateCommentAction} className="space-y-4 rounded-xl border border-line bg-surface p-5">
          <p className="text-sm text-muted">{H.privateComment.body}</p>
          {commentResult && (
            <p
              role="status"
              className={params.comment === "sent" ? "rounded-lg bg-oa-bg px-3 py-2 text-sm text-oa" : "rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger"}
            >
              {commentResult}
            </p>
          )}
          <fieldset>
            <legend className="text-sm font-medium text-ink">{H.privateComment.kind}</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {COMMENT_KINDS.map((k, i) => (
                <label key={k} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-ink has-checked:border-accent">
                  <input type="radio" name="kind" value={k} required defaultChecked={i === 0} className="accent-accent" />
                  {H.privateComment.kinds[k]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <Label htmlFor="comment-body">{H.privateComment.message}</Label>
            <Textarea id="comment-body" name="body" required minLength={COMMENT_MIN} maxLength={COMMENT_MAX} rows={4} className="mt-1" />
          </div>
          {!user && (
            <div>
              <Label htmlFor="comment-email">{H.privateComment.email}</Label>
              <Input id="comment-email" name="email" type="email" autoComplete="email" className="mt-1" aria-describedby="comment-email-hint" />
              <p id="comment-email-hint" className="mt-1 text-xs text-muted">
                {H.privateComment.emailHint}
              </p>
            </div>
          )}
          <SubmitButton>{H.privateComment.send}</SubmitButton>
        </form>
      </Section>

      {/* 12. Official handles */}
      <SocialLinks handles={feedback.socialHandles} variant="block" />

      {/* 12. Legal strip */}
      <section className="mt-10 border-t border-line pt-4">
        <h2 className="sr-only">{H.legalTitle}</h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
          {legal.map((l) => (
            <li key={l.type}>
              <Link href={`/${l.type}`} className="hover:underline">
                {H.legalVersion(LEGAL_TITLES[l.type as keyof typeof LEGAL_TITLES] ?? l.type, l.version, formatResetDate(l.effectiveAt.toISOString()))}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
