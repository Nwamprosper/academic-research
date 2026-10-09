import Link from "next/link";
import { AdminFlash } from "@/components/admin/flash";
import { ConfirmForm } from "@/components/admin/confirm-form";
import { DataTable, DetailList, Drawer, ExportLink, FilterTabs, hrefWith, PageHeader, Pager, Panel, StatusPill } from "@/components/admin/kit";
import { ArticleBody } from "@/components/help/article-body";
import { Button, buttonClass, cx, Input, Label, Textarea } from "@/components/ui";
import { deleteFaqAction, publishLegalAction, retireLegalAction, saveArticleAction, saveFaqAction, saveLegalAction } from "@/lib/actions/admin-content";
import { requireAdmin } from "@/lib/admin/access";
import {
  CHAT_FILTERS,
  CONTENT_TABS,
  chatList,
  chatTranscript,
  consentReport,
  faqItems,
  helpArticle,
  helpArticles,
  legalVersion,
  legalVersions,
  unansweredQuestions,
  type ChatFilter,
  type ContentTab,
} from "@/lib/admin/content";
import { maskEmail } from "@/lib/admin/mask";
import { formatResetDate, formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";
import { HELP_CATEGORIES } from "@/lib/help/articles";
import { fillFacts, loadHelpFacts } from "@/lib/help/facts";

const A = ADMIN_COPY;
const K = A.content;
const PATH = "/admin/content";

type Params = { tab?: string; open?: string; type?: string; filter?: string; category?: string; page?: string; msg?: string; error?: string };

const when = (d: Date | null | undefined) => (d ? formatTransactionTime(d.toISOString()) : "–");
const day = (d: Date) => formatResetDate(d.toISOString());
const dateInput = (d: Date | null | undefined) => (d ?? new Date()).toISOString().slice(0, 10);
const legalTone = (status: string) => (status === "draft" ? "pending" : status);
const selectClass = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink";

export default async function AdminContentPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin({ permission: "settings" });
  const params = await searchParams;
  const tab: ContentTab = (CONTENT_TABS as readonly string[]).includes(params.tab ?? "") ? (params.tab as ContentTab) : "legal";
  const page = Math.max(1, Number(params.page) || 1);
  const base = { ...params, msg: undefined, error: undefined };

  return (
    <div className="space-y-4">
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader
        title={K.title}
        body={K.body}
        actions={
          <Link href="/admin/settings" className="text-xs font-medium text-accent-ink hover:underline">
            {K.bannerLink}
          </Link>
        }
      />
      <FilterTabs
        path={PATH}
        params={{}}
        name="tab"
        current={tab === "legal" ? "" : tab}
        options={CONTENT_TABS.map((t) => ({ id: t === "legal" ? "" : t, label: K.tabs[t] }))}
      />
      {tab === "legal" && <LegalTab params={base} />}
      {tab === "consents" && <ConsentsTab params={base} page={page} />}
      {tab === "articles" && <ArticlesTab params={base} />}
      {tab === "faq" && <FaqTab />}
      {tab === "chats" && <ChatsTab params={base} page={page} />}
      {tab === "unanswered" && <UnansweredTab />}
    </div>
  );
}

async function LegalTab({ params }: { params: Params }) {
  const [versions, facts] = await Promise.all([legalVersions(), loadHelpFacts().catch(() => ({}))]);
  const isNew = params.open === "new";
  const type = params.type === "privacy" ? "privacy" : "terms";
  const opened = isNew ? null : params.open ? await legalVersion(params.open) : null;
  const template = isNew ? (versions.find((v) => v.type === type && v.status === "active") ?? versions.find((v) => v.type === type)) : opened;
  const editable = isNew || opened?.status === "draft";
  const closeHref = hrefWith(PATH, params, { open: null, type: null });
  const self = hrefWith(PATH, params, {});

  return (
    <>
      {(["terms", "privacy"] as const).map((t) => (
        <Panel
          key={t}
          title={K.legalTypes[t]}
          actions={
            <Link href={hrefWith(PATH, params, { open: "new", type: t })} className={buttonClass("secondary", "sm")}>
              {K.newVersion}
            </Link>
          }
        >
          <DataTable
            rows={versions.filter((v) => v.type === t)}
            rowKey={(v) => v.id}
            rowHref={(v) => hrefWith(PATH, params, { open: v.id, type: null })}
            columns={[
              { label: K.cols.version, primary: true, cell: (v) => <span className="font-mono">{v.version}</span> },
              { label: K.cols.status, cell: (v) => <StatusPill status={legalTone(v.status)} label={K.legalStatus[v.status] ?? v.status} /> },
              { label: K.cols.effective, cell: (v) => day(v.effectiveAt) },
              { label: K.cols.published, hideOnMobile: true, cell: (v) => when(v.publishedAt) },
              { label: K.cols.material, hideOnMobile: true, cell: (v) => (v.material ? K.yes : K.no) },
            ]}
          />
        </Panel>
      ))}

      {(isNew || opened) && (
        <Drawer title={isNew ? `${K.newVersion}: ${K.legalTypes[type]}` : `${K.legalTypes[opened!.type]} ${opened!.version}`} closeHref={closeHref}>
          {editable ? (
            <Panel>
              <form action={saveLegalAction} className="space-y-3">
                {opened && <input type="hidden" name="id" value={opened.id} />}
                <input type="hidden" name="type" value={opened?.type ?? type} />
                <input type="hidden" name="returnTo" value={self} />
                {isNew && template && <p className="text-xs text-muted">{K.copyFrom(template.version)}</p>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="legal-version">{K.version}</Label>
                    <Input id="legal-version" name="version" required maxLength={20} defaultValue={isNew ? "" : opened?.version} />
                  </div>
                  <div>
                    <Label htmlFor="legal-effective">{K.effectiveAt}</Label>
                    <Input id="legal-effective" name="effectiveAt" type="date" required defaultValue={dateInput(isNew ? null : opened?.effectiveAt)} />
                  </div>
                </div>
                <div>
                  <Label htmlFor="legal-summary">{K.summary}</Label>
                  <Textarea id="legal-summary" name="summary" rows={3} required maxLength={1000} defaultValue={template?.summary ?? ""} />
                </div>
                <div>
                  <Label htmlFor="legal-body">{K.bodyLabel}</Label>
                  <Textarea id="legal-body" name="body" rows={16} required className="font-mono text-xs" defaultValue={template?.body ?? ""} />
                </div>
                <div>
                  <Label htmlFor="legal-log">{K.changeLog}</Label>
                  <Textarea id="legal-log" name="changeLog" rows={2} maxLength={2000} defaultValue={isNew ? "" : (opened?.changeLog ?? "")} />
                </div>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" name="material" defaultChecked={isNew ? false : opened?.material} className="size-4 accent-accent" />
                  {K.material}
                </label>
                <Button type="submit" size="sm">
                  {K.save}
                </Button>
              </form>
            </Panel>
          ) : (
            <p className="text-xs text-muted">{K.locked}</p>
          )}

          {opened && (
            <>
              {(opened.status === "draft" || opened.status === "scheduled") && (
                <div className="flex flex-wrap gap-2">
                  {opened.status === "draft" && (
                    <ConfirmForm action={publishLegalAction} label={K.publish} variant="primary" summary={K.publishSummary(opened.material)}>
                      <input type="hidden" name="id" value={opened.id} />
                    </ConfirmForm>
                  )}
                  <ConfirmForm action={retireLegalAction} label={K.retire} variant="danger" summary={K.retireSummary}>
                    <input type="hidden" name="id" value={opened.id} />
                  </ConfirmForm>
                </div>
              )}
              <Panel title={K.preview}>
                <DetailList
                  items={[
                    [K.cols.status, <StatusPill key="s" status={legalTone(opened.status)} label={K.legalStatus[opened.status] ?? opened.status} />],
                    [K.cols.effective, day(opened.effectiveAt)],
                    [K.cols.material, opened.material ? K.yes : K.no],
                  ]}
                />
                <p className="mt-3 rounded-xl bg-sunken px-4 py-3 text-sm text-ink">{fillFacts(opened.summary, facts)}</p>
                <div className="mt-3">
                  <ArticleBody markdown={fillFacts(opened.body, facts)} anchors />
                </div>
                {opened.changeLog.trim() && <p className="mt-4 whitespace-pre-line border-t border-line pt-3 text-xs text-muted">{opened.changeLog}</p>}
              </Panel>
            </>
          )}
        </Drawer>
      )}
    </>
  );
}

async function ConsentsTab({ params, page }: { params: Params; page: number }) {
  const { rows, hasNext, byVersion } = await consentReport(page);
  return (
    <>
      <Panel title={K.consentTotals} actions={<ExportLink href="/api/admin/export/consents?range=90d" />}>
        <p className="mb-3 text-xs text-muted">{K.consentsBody}</p>
        {byVersion.length === 0 ? (
          <p className="text-sm text-muted">–</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {byVersion.map((g) => (
              <li key={`${g.type}-${g.version}-${g.method}`} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span className="text-ink">
                  {K.legalTypes[g.type] ?? g.type} <span className="font-mono">{g.version}</span> · {K.methods[g.method] ?? g.method}
                </span>
                <span className="font-semibold tabular-nums text-ink">{g.count.toLocaleString("en-GB")}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => `/admin/users?open=${r.userId}`}
        columns={[
          { label: K.consentCols.when, primary: true, cell: (r) => when(r.createdAt) },
          { label: K.consentCols.user, cell: (r) => maskEmail(r.email) || r.userId.slice(0, 8) },
          { label: K.consentCols.document, hideOnMobile: true, cell: (r) => K.legalTypes[r.documentType] ?? r.documentType },
          { label: K.consentCols.version, cell: (r) => <span className="font-mono">{r.version}</span> },
          { label: K.consentCols.method, hideOnMobile: true, cell: (r) => K.methods[r.method] ?? r.method },
        ]}
      />
      <Pager path={PATH} params={params} page={page} hasNext={hasNext} />
    </>
  );
}

async function ArticlesTab({ params }: { params: Params }) {
  const category = HELP_CATEGORIES.some((c) => c.id === params.category) ? params.category! : "";
  const isNew = params.open === "new";
  const [rows, opened, facts] = await Promise.all([
    helpArticles(category),
    params.open && !isNew ? helpArticle(params.open) : null,
    loadHelpFacts().catch(() => ({})),
  ]);
  const closeHref = hrefWith(PATH, params, { open: null });
  const self = hrefWith(PATH, params, {});
  const categoryTitle = (id: string) => HELP_CATEGORIES.find((c) => c.id === id)?.title ?? id;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">{K.articlesBody}</p>
        <Link href={hrefWith(PATH, params, { open: "new" })} className={buttonClass("secondary", "sm")}>
          {K.newArticle}
        </Link>
      </div>
      <FilterTabs
        path={PATH}
        params={{ tab: "articles" }}
        name="category"
        current={category}
        options={[{ id: "", label: K.allCategories }, ...HELP_CATEGORIES.map((c) => ({ id: c.id, label: c.title }))]}
      />
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => hrefWith(PATH, params, { open: r.id })}
        columns={[
          { label: K.articleCols.title, primary: true, cell: (r) => r.title },
          { label: K.articleCols.category, hideOnMobile: true, cell: (r) => categoryTitle(r.category) },
          { label: K.articleCols.status, cell: (r) => <StatusPill status={r.published ? "active" : "snoozed"} label={r.published ? K.articlePublished : K.articleHidden} /> },
          { label: K.articleCols.votes, hideOnMobile: true, cell: (r) => K.votes(r.helpfulCount, r.notHelpfulCount) },
          { label: K.articleCols.updated, hideOnMobile: true, cell: (r) => `${when(r.updatedAt)} · v${r.version}` },
        ]}
      />

      {(isNew || opened) && (
        <Drawer title={opened?.title ?? K.newArticle} closeHref={closeHref}>
          <Panel>
            <form action={saveArticleAction} className="space-y-3">
              {opened && <input type="hidden" name="id" value={opened.id} />}
              <input type="hidden" name="returnTo" value={self} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="article-slug">{K.articleFields.slug}</Label>
                  <Input id="article-slug" name="slug" required maxLength={80} defaultValue={opened?.slug ?? ""} />
                </div>
                <div>
                  <Label htmlFor="article-category">{K.articleFields.category}</Label>
                  <select id="article-category" name="category" defaultValue={opened?.category ?? category ?? HELP_CATEGORIES[0].id} className={selectClass}>
                    {HELP_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <Label htmlFor="article-title">{K.articleFields.title}</Label>
                <Input id="article-title" name="title" required maxLength={160} defaultValue={opened?.title ?? ""} />
              </div>
              <div>
                <Label htmlFor="article-answer">{K.articleFields.answer}</Label>
                <Textarea id="article-answer" name="answer" rows={2} required maxLength={400} defaultValue={opened?.answer ?? ""} />
              </div>
              <div>
                <Label htmlFor="article-body">{K.articleFields.body}</Label>
                <Textarea id="article-body" name="body" rows={12} className="font-mono text-xs" defaultValue={opened?.body ?? ""} />
              </div>
              <div>
                <Label htmlFor="article-related">{K.articleFields.related}</Label>
                <Input id="article-related" name="related" maxLength={500} defaultValue={opened?.related.join(", ") ?? ""} />
              </div>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="published" defaultChecked={opened ? opened.published : true} className="size-4 accent-accent" />
                {K.articleFields.published}
              </label>
              <Button type="submit" size="sm">
                {K.save}
              </Button>
            </form>
          </Panel>
          {opened && (
            <Panel title={K.preview}>
              <p className="mb-3 rounded-xl bg-sunken px-4 py-3 text-sm text-ink">{fillFacts(opened.answer, facts)}</p>
              <ArticleBody markdown={fillFacts(opened.body, facts)} />
            </Panel>
          )}
        </Drawer>
      )}
    </>
  );
}

function FaqForm({ item }: { item?: { id: string; question: string; answer: string; sort: number; status: string } }) {
  const key = item?.id ?? "new";
  return (
    <form action={saveFaqAction} className="space-y-2">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div>
        <Label htmlFor={`faq-q-${key}`}>{K.faqFields.question}</Label>
        <Input id={`faq-q-${key}`} name="question" required maxLength={300} defaultValue={item?.question ?? ""} />
      </div>
      <div>
        <Label htmlFor={`faq-a-${key}`}>{K.faqFields.answer}</Label>
        <Textarea id={`faq-a-${key}`} name="answer" rows={3} required maxLength={2000} defaultValue={item?.answer ?? ""} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-muted">
          {K.faqFields.sort}
          <Input name="sort" type="number" defaultValue={item?.sort ?? 0} className="mt-1 h-8 w-20 text-xs" />
        </label>
        <label className="text-xs text-muted">
          {K.faqFields.status}
          <select name="status" defaultValue={item?.status ?? "published"} className="mt-1 block h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink">
            {Object.entries(K.faqStatus).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" size="sm" variant={item ? "secondary" : "primary"}>
          {item ? K.save : K.addFaq}
        </Button>
      </div>
    </form>
  );
}

async function FaqTab() {
  const items = await faqItems();
  return (
    <>
      <p className="text-xs text-muted">{K.faqBody}</p>
      {items.map((item) => (
        <Panel
          key={item.id}
          actions={
            <form action={deleteFaqAction}>
              <input type="hidden" name="id" value={item.id} />
              <Button type="submit" size="sm" variant="danger">
                {K.delete}
              </Button>
            </form>
          }
        >
          <FaqForm item={item} />
        </Panel>
      ))}
      <Panel title={K.addFaq}>
        <FaqForm />
      </Panel>
    </>
  );
}

async function ChatsTab({ params, page }: { params: Params; page: number }) {
  const filter = (CHAT_FILTERS as readonly string[]).includes(params.filter ?? "") ? (params.filter as ChatFilter) : "";
  const [{ rows, hasNext }, opened] = await Promise.all([chatList(filter, page), params.open ? chatTranscript(params.open) : null]);
  const userIds = [...new Set([...rows.map((r) => r.userId), opened?.userId].filter((id): id is string => Boolean(id)))];
  const users = userIds.length ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } }) : [];
  const email = new Map(users.map((u) => [u.id, u.email]));
  const who = (userId: string | null) => (userId ? maskEmail(email.get(userId)) || K.member : K.visitor);
  const closeHref = hrefWith(PATH, params, { open: null });

  return (
    <>
      <p className="text-xs text-muted">{K.chatsBody}</p>
      <FilterTabs
        path={PATH}
        params={{ tab: "chats" }}
        name="filter"
        current={filter}
        options={CHAT_FILTERS.map((f) => ({ id: f, label: K.chatFilters[f] }))}
      />
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => hrefWith(PATH, params, { open: r.id })}
        columns={[
          { label: K.chatCols.when, primary: true, cell: (r) => when(r.lastMessageAt) },
          { label: K.chatCols.who, cell: (r) => who(r.userId) },
          { label: K.chatCols.status, cell: (r) => <StatusPill status={r.status === "ticket" ? "waiting" : r.status === "closed" ? "resolved" : "new"} label={K.chatStatus[r.status] ?? r.status} /> },
          { label: K.chatCols.messages, hideOnMobile: true, cell: (r) => r._count.messages },
          { label: K.chatCols.downs, hideOnMobile: true, cell: (r) => (r.thumbsDown ? <StatusPill status="warning" label={String(r.thumbsDown)} /> : "–") },
          { label: K.chatCols.rating, hideOnMobile: true, cell: (r) => (r.satisfaction ? K.rating(r.satisfaction) : "–") },
        ]}
      />
      <Pager path={PATH} params={params} page={page} hasNext={hasNext} />

      {opened && (
        <Drawer title={K.transcript} closeHref={closeHref}>
          <Panel
            actions={
              <span className="flex gap-3 text-xs">
                {opened.ticket && (
                  <Link href={`/admin/support?open=${opened.ticket.id}`} className="text-accent-ink hover:underline">
                    {K.openTicket}
                  </Link>
                )}
                {opened.userId && (
                  <Link href={`/admin/users?open=${opened.userId}`} className="text-accent-ink hover:underline">
                    {K.openUser}
                  </Link>
                )}
              </span>
            }
          >
            <DetailList
              items={[
                [K.chatCols.who, who(opened.userId)],
                [K.chatCols.status, K.chatStatus[opened.status] ?? opened.status],
                [K.chatCols.rating, opened.satisfaction ? K.rating(opened.satisfaction) : "–"],
              ]}
            />
          </Panel>
          <ul className="space-y-2">
            {opened.messages.map((m) => (
              <li key={m.id} className={cx("rounded-lg px-3 py-2 text-sm", m.sender === "user" ? "bg-accent-soft" : "bg-surface ring-1 ring-line")}>
                <p className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <span>
                    {K.senders[m.sender] ?? m.sender} · {when(m.createdAt)}
                  </span>
                  {m.noAnswer && <StatusPill status="warning" label={K.noAnswerTag} />}
                  {m.helpful === false && <StatusPill status="critical" label={K.downTag} />}
                  {m.helpful === true && <StatusPill status="ok" label={K.upTag} />}
                </p>
                <p className="whitespace-pre-wrap text-ink">{m.text}</p>
              </li>
            ))}
          </ul>
        </Drawer>
      )}
    </>
  );
}

async function UnansweredTab() {
  const rows = await unansweredQuestions();
  return (
    <Panel>
      <p className="mb-3 text-xs text-muted">{K.unansweredBody}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{K.noUnanswered}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block whitespace-pre-wrap text-sm text-ink">{r.question || "–"}</span>
                <span className="block text-xs text-muted">{when(r.at)}</span>
              </span>
              <Link href={`${PATH}?tab=chats&open=${r.conversationId}`} className="text-xs font-medium text-accent-ink hover:underline">
                {K.openChat}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
