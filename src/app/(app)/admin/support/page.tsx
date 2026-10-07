import Link from "next/link";
import { AdminFlash } from "@/components/admin/flash";
import { DataTable, DetailList, Drawer, ExportLink, FilterTabs, hrefWith, PageHeader, Pager, Panel, StatusPill } from "@/components/admin/kit";
import { ReplyBox } from "@/components/admin/reply-box";
import { Button } from "@/components/ui";
import { replyTicketAction, ticketPriorityAction, ticketStatusAction } from "@/lib/actions/admin-support";
import { requireAdmin } from "@/lib/admin/access";
import { maskEmail } from "@/lib/admin/mask";
import { listTickets, ticketDetail, type TicketFilter } from "@/lib/admin/support";
import { formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { TICKET_CATEGORIES } from "@/lib/support/sla";

const A = ADMIN_COPY;
const S = A.support;
const FILTERS: TicketFilter[] = ["", "overdue", "new", "in_progress", "waiting", "resolved"];

type Params = { status?: string; category?: string; page?: string; open?: string; msg?: string; error?: string };

const when = (d: Date) => formatTransactionTime(d.toISOString());

export default async function AdminSupportPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin({ permission: "support" });
  const params = await searchParams;
  const status = (FILTERS.includes(params.status as TicketFilter) ? params.status : "") as TicketFilter;
  const category = (TICKET_CATEGORIES as readonly string[]).includes(params.category ?? "") ? params.category! : "";
  const page = Math.max(1, Number(params.page) || 1);
  const [{ rows, hasNext, byCategory }, detail] = await Promise.all([listTickets({ status, category, page }), params.open ? ticketDetail(params.open) : null]);
  const self = hrefWith("/admin/support", params, {});
  const closeHref = hrefWith("/admin/support", params, { open: null });

  return (
    <div>
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader title={A.nav.support} body={S.body} actions={<ExportLink href="/api/admin/export/tickets?range=90d" />} />
      <div className="mb-3">
        <FilterTabs path="/admin/support" params={{ ...params, page: undefined }} name="status" current={status} options={FILTERS.map((f) => ({ id: f, label: S.filters[f] }))} />
      </div>
      <div className="mb-4">
        <FilterTabs
          path="/admin/support"
          params={{ ...params, page: undefined }}
          name="category"
          current={category}
          options={["", ...TICKET_CATEGORIES].map((c) => ({ id: c, label: c && byCategory[c] ? `${S.categories[c]} (${byCategory[c]})` : S.categories[c] }))}
        />
      </div>

      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => hrefWith("/admin/support", params, { open: r.id })}
        columns={[
          {
            label: S.cols.subject,
            primary: true,
            cell: (r) => (
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="min-w-0 truncate">{r.subject}</span>
                {r.priority === "high" && <StatusPill status="warning" label={S.high} />}
                {r.overdue && <StatusPill status="critical" label={S.overdue} />}
              </span>
            ),
          },
          { label: S.cols.from, hideOnMobile: true, cell: (r) => maskEmail(r.user?.email ?? r.contactEmail) || S.visitor },
          { label: S.cols.topic, cell: (r) => S.categories[r.category] ?? r.category },
          { label: S.cols.status, cell: (r) => <StatusPill status={r.status} label={S.statuses[r.status]} /> },
          { label: S.cols.due, hideOnMobile: true, cell: (r) => (r.firstResponseAt ? "–" : when(r.dueAt)) },
          { label: S.cols.activity, cell: (r) => when(r.lastActivityAt) },
        ]}
      />
      <Pager path="/admin/support" params={params} page={page} hasNext={hasNext} />

      {detail && (
        <Drawer title={detail.ticket.subject} closeHref={closeHref}>
          <Panel>
            <DetailList
              items={[
                [S.cols.from, detail.ticket.user ? maskEmail(detail.ticket.user.email) || detail.ticket.user.id : maskEmail(detail.ticket.contactEmail) || S.visitor],
                [S.cols.topic, S.categories[detail.ticket.category] ?? detail.ticket.category],
                [S.cols.status, <StatusPill key="s" status={detail.ticket.status} label={S.statuses[detail.ticket.status]} />],
                [S.cols.due, detail.ticket.firstResponseAt ? when(detail.ticket.firstResponseAt) : `${when(detail.dueAt)}${detail.overdue ? ` · ${S.overdue}` : ""}`],
                ...(detail.ticket.orderReference ? ([[S.order, <span key="o" className="font-mono">{detail.ticket.orderReference}</span>]] as [string, React.ReactNode][]) : []),
                ...(detail.ticket.attachments.length
                  ? ([
                      [
                        S.attachments,
                        <span key="a" className="flex gap-3">
                          {detail.ticket.attachments.map((_, i) => (
                            <a key={i} href={`/api/admin/tickets/${detail.ticket.id}/attachments/${i}`} target="_blank" rel="noreferrer" className="text-accent-ink hover:underline">
                              {i + 1}
                            </a>
                          ))}
                        </span>,
                      ],
                    ] as [string, React.ReactNode][])
                  : []),
              ]}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <form action={ticketStatusAction} className="flex items-center gap-2">
                <input type="hidden" name="ticketId" value={detail.ticket.id} />
                <input type="hidden" name="returnTo" value={self} />
                <select name="status" defaultValue={detail.ticket.status} aria-label={S.setStatus} className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink">
                  {Object.entries(S.statuses).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <Button type="submit" size="sm" variant="secondary">
                  {S.setStatus}
                </Button>
              </form>
              <form action={ticketPriorityAction}>
                <input type="hidden" name="ticketId" value={detail.ticket.id} />
                <input type="hidden" name="returnTo" value={self} />
                <input type="hidden" name="priority" value={detail.ticket.priority === "high" ? "normal" : "high"} />
                <Button type="submit" size="sm" variant="ghost">
                  {S.priority}: {S.priorities[detail.ticket.priority === "high" ? "normal" : "high"]}
                </Button>
              </form>
            </div>
          </Panel>

          <Panel
            title={S.context}
            actions={
              detail.ticket.user && (
                <span className="flex gap-3 text-xs">
                  <Link href={`/admin/users?open=${detail.ticket.user.id}`} className="text-accent-ink hover:underline">
                    {S.openUser}
                  </Link>
                  <Link href={`/admin/ledger?user=${detail.ticket.user.id}`} className="text-accent-ink hover:underline">
                    {S.openLedger}
                  </Link>
                </span>
              )
            }
          >
            {!detail.pack ? (
              <p className="text-sm text-muted">{S.noAccount}</p>
            ) : (
              <DetailList
                items={[
                  [S.contextItems.plan, detail.pack.plan],
                  [S.contextItems.coins, detail.pack.coins.toLocaleString("en-GB")],
                  [S.contextItems.devices, detail.pack.devices],
                  [S.contextItems.actions, detail.pack.lastActions.map((a) => `${a.action} ${a.coins > 0 ? "+" : ""}${a.coins}`).join(", ") || "–"],
                  [S.contextItems.lastError, detail.pack.lastError ? `${detail.pack.lastError.task}: ${detail.pack.lastError.error.slice(0, 140)}` : "–"],
                  [
                    S.contextItems.groups,
                    detail.pack.groups.length
                      ? detail.pack.groups.map((g) => (
                          <Link key={g.code} href={`/admin/search?q=${g.code}`} className="mr-2 font-mono hover:underline">
                            {g.code} · {g.seatStatus}
                          </Link>
                        ))
                      : "–",
                  ],
                  [S.contextItems.orders, detail.pack.orders.map((o) => `${o.kind} ${o.amount} ${o.status}`).join("; ") || "–"],
                ]}
              />
            )}
          </Panel>

          <Panel title={S.messages}>
            <ul className="space-y-2">
              {detail.ticket.messages.map((m) => (
                <li
                  key={m.id}
                  className={`rounded-lg px-3 py-2 text-sm ${m.internal ? "border border-dashed border-line bg-sunken" : m.fromAdmin ? "bg-accent-soft" : "bg-surface ring-1 ring-line"}`}
                >
                  <p className="mb-1 text-xs text-muted">
                    {m.internal ? S.internalNote : m.fromAdmin ? S.senders.agent : S.senders.user} · {when(m.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap text-ink">{m.body}</p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title={S.reply}>
            <ReplyBox action={replyTicketAction} ticketId={detail.ticket.id} returnTo={self} canned={detail.canned.map((c) => ({ id: c.id, title: c.title, body: c.body }))} />
          </Panel>

          {detail.ticket.conversation && (
            <Panel title={S.transcript}>
              <ul className="space-y-1.5 text-sm">
                {detail.ticket.conversation.messages.map((m) => (
                  <li key={m.id}>
                    <span className="text-xs font-semibold text-muted">{S.senders[m.sender] ?? m.sender}: </span>
                    <span className="whitespace-pre-wrap text-ink">{m.text}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </Drawer>
      )}
    </div>
  );
}
