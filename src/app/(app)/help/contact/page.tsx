import Link from "next/link";
import { HelpPageHeader } from "@/components/help/article-list";
import { Button, Input, Label, Textarea } from "@/components/ui";
import { createTicketAction, followUpTicketAction } from "@/lib/actions/help";
import { formatTransactionTime } from "@/lib/billing/format";
import { HELP_COPY } from "@/lib/copy/help";
import { isEnabled } from "@/lib/flags";
import { getCurrentUser } from "@/lib/session";
import { TICKET_CATEGORIES } from "@/lib/support/sla";
import { myTickets } from "@/lib/support/tickets";

export const metadata = { title: HELP_COPY.contactPage.title };

const C = HELP_COPY.contactPage;
const when = (d: Date) => formatTransactionTime(d.toISOString());

export default async function HelpContactPage({ searchParams }: { searchParams: Promise<{ sent?: string; followed?: string; error?: string; category?: string }> }) {
  const [params, user, open] = await Promise.all([searchParams, getCurrentUser(), isEnabled("supportDesk")]);
  const tickets = user ? await myTickets(user.id) : [];
  const preset = (TICKET_CATEGORIES as readonly string[]).includes(params.category ?? "") ? params.category : "";

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <HelpPageHeader title={C.title} body={C.body} />
      {params.sent && <p className="mb-4 rounded-lg bg-oa-bg px-3 py-2 text-sm text-oa">{C.sent}</p>}
      {params.followed && <p className="mb-4 rounded-lg bg-oa-bg px-3 py-2 text-sm text-oa">{C.followed}</p>}
      {params.error && <p className="mb-4 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{C.errors[params.error] ?? C.errors.MISSING}</p>}

      {!open ? (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">{C.paused}</p>
      ) : (
        <form action={createTicketAction} className="space-y-4 rounded-xl border border-line bg-surface p-5">
          <div>
            <Label htmlFor="category">{C.category}</Label>
            <select id="category" name="category" required defaultValue={preset} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink">
              <option value="" disabled>
                {C.category}
              </option>
              {TICKET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {C.categories[c]}
                </option>
              ))}
            </select>
          </div>
          {!user && (
            <div>
              <Label htmlFor="email">{C.email}</Label>
              <Input id="email" name="email" type="email" required autoComplete="email" className="mt-1" />
            </div>
          )}
          <div>
            <Label htmlFor="subject">{C.subject}</Label>
            <Input id="subject" name="subject" required maxLength={160} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="body">{C.message}</Label>
            <Textarea id="body" name="body" required maxLength={5000} rows={6} className="mt-1" />
            <p className="mt-1 text-xs text-muted">{C.messageHint}</p>
          </div>
          <div>
            <Label htmlFor="orderReference">{C.order}</Label>
            <Input id="orderReference" name="orderReference" maxLength={80} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="attachments">{C.attachments}</Label>
            <input id="attachments" name="attachments" type="file" accept="image/png,image/jpeg,image/webp" multiple className="mt-1 block w-full text-sm text-muted" />
          </div>
          <Button type="submit">{C.send}</Button>
          {!user && (
            <p className="text-xs text-muted">
              <Link href="/login?callbackUrl=/help/contact" className="text-accent-ink hover:underline">
                {C.signInHint}
              </Link>
            </p>
          )}
        </form>
      )}

      {user && (
        <section className="mt-10">
          <h2 className="text-lg font-bold text-ink">{C.mine}</h2>
          {tickets.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{C.none}</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {tickets.map((t) => (
                <li key={t.id}>
                  <details className="rounded-xl border border-line bg-surface p-4" open={t.status === "waiting"}>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{t.subject}</span>
                      <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold text-muted">{C.statuses[t.status] ?? t.status}</span>
                    </summary>
                    <ul className="mt-3 space-y-2">
                      {t.messages.map((m) => (
                        <li key={m.id} className={`rounded-lg px-3 py-2 text-sm ${m.fromAdmin ? "bg-accent-soft" : "bg-sunken"}`}>
                          <p className="mb-0.5 text-xs text-muted">
                            {m.fromAdmin ? C.team : C.you} · {when(m.createdAt)}
                          </p>
                          <p className="whitespace-pre-wrap text-ink">{m.body}</p>
                        </li>
                      ))}
                    </ul>
                    {t.status !== "resolved" && (
                      <form action={followUpTicketAction} className="mt-3 space-y-2">
                        <input type="hidden" name="ticketId" value={t.id} />
                        <Textarea name="body" required maxLength={5000} rows={3} aria-label={C.followUp} placeholder={C.followUp} />
                        <Button type="submit" size="sm" variant="secondary">
                          {C.followUpSend}
                        </Button>
                      </form>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
