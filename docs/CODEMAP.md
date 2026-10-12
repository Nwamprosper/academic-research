# Libresci code map
Next 16 App Router (src/app), React 19, Tailwind, Prisma 7 (Postgres), next-auth 5, vitest. Checks: `npm run lint`, `npm run typecheck`, `npm test`.
## Routes and layouts
src/app/layout.tsx: root layout; fonts DM Sans, Fraunces, Source Serif 4
src/app/(app)/layout.tsx: signed-in shell (uses components/app-shell.tsx)
src/app/(app)/page.tsx: home
src/app/(app)/projects/[id]/layout.tsx: project hub layout; sub-routes documents, outputs, corrections, searches
src/app/(app)/{write,research}: Write tab (components/write-start.tsx, lib/copy/write.ts) and Research tab (reuses home-search.tsx)
src/app/(app)/{pricing,checkout,help,status,papers,projects}: top-level app pages (/groups redirects to /account/groups in next.config.ts)
src/app/(app)/account/{page,billing,plans,wallet,groups}: Account hub and sub-pages (wallet = referrals)
src/app/(auth)/: login, register, forgot/reset password, verify-email
src/app/{r,join}/[code]/route.ts: referral and group join links
src/app/api/: chat, uploads, exports, figures, wallet, cron, webhooks, per-project generation
## UI and styles
src/components/ui.tsx: shared primitives; new components go in src/components/ui/ (no index.ts)
src/components/{app-shell,sidebar-projects,user-menu}.tsx: nav shell (NAV = five tabs: bottom bar, icon rail, sidebar)
src/components/ui/{page-header,coin-sheet,coin-card,cost-label,confirm-cost-sheet,sticky-action-bar}.tsx: PageHeader, coin sheet/card, cost label, confirm-cost sheet, action bar; coin-meter.tsx is the header coin pill
src/components/{icons,control-icons,logo,skeletons,submit-button,step-indicator,theme-toggle}.tsx: shared pieces
src/app/globals.css: semantic variables aliased to src/styles/tokens.css (palette, type scale); /design page: src/app/design/page.tsx
src/lib/copy/*.ts, src/lib/copy.ts: UI strings, one file per feature
## Auth
src/auth.ts: next-auth config; src/lib/{session,oauth,security}.ts, src/lib/security/*: sessions, devices, rate limits
src/lib/admin/{access,totp,two-factor,permissions}.ts: admin access and 2FA
## Coins, plans, payments
src/lib/billing/{config,defaults,gate,cost,quote,fulfil,refunds,spend-cap,plan-features}.ts: pricing, charging, caps
src/lib/billing/paystack/*, src/app/api/paystack/webhook/route.ts: Paystack
src/lib/billing/flutterwave/*, src/app/api/flutterwave/webhook/route.ts: Flutterwave
src/components/{coin-pill,coin-meter,use-wallet,low-coin-reminder,pricing-view,checkout-form,plan-banner}.tsx: coin and plan UI
src/lib/actions/billing.ts, src/app/api/wallet/route.ts: billing actions, wallet API
## Referrals and groups
src/lib/withdrawals/{service,banks}.ts, src/lib/actions/{withdrawals,admin-withdrawals}.ts: cash withdrawals of referral commission (manual payout); UI components/withdraw-section.tsx, admin/withdrawals page
src/lib/referrals/{service,cookie}.ts: referral logic
src/lib/groups/{service,rules,risk}.ts, src/lib/actions/groups.ts: groups
src/components/{group-pool,group-status}.tsx: group UI
## RAG and writing
src/lib/ai/prompts/*: prompts; src/lib/ai/{generate,models,embeddings,citations,citation-styles,types}.ts
src/lib/ai/providers/{anthropic,openai}.ts: model clients
src/lib/rag/{ingest,chunk,retrieve,context,extract}.ts: ingestion and retrieval
src/lib/generation/*: generation pipeline and store
src/lib/full-document/{plan,runner,writers,prompts,assemble,memory}.ts: full-document runner
src/lib/templates/{library,schema,resolve,layout}.ts: document templates (5 chapters hardcoded in library.ts)
src/lib/it-report/chapters.ts: SIWES report chapters; src/lib/work-types.ts: work types
src/lib/{brief,quality,figures,analysis,corrections}/*: brief, quality tier, figures, analysis, corrections
## Paper fetching
src/lib/academic/{openalex,unpaywall,semantic-scholar,search,doi}.ts: sources; src/lib/papers/*: shortlists
## Uploads and storage
src/lib/uploads/{blob,storage,service,extract,kinds,image-resize}.ts: Vercel Blob (local fallback)
src/app/api/uploads/*, src/app/api/files/*: upload routes; src/components/{project-files,upload-entry,storage-bar}.tsx
## Export
src/lib/export/{docx,html,pdf,service,numbering,cover,references}.ts: document export
src/lib/presentation/{pptx,pdf,schema,theme}.ts: presentation export
src/app/api/projects/[id]/{outputs/[outputId]/export,presentation}/route.ts, src/app/api/exports/[exportId]/route.ts: export routes
## Database
prisma/schema.prisma: models; prisma/migrations/: migrations; src/lib/db.ts: client
UsageEvent: model used for cost tracking
## Cron
vercel.json: /api/cron/cleanup daily 02:00; src/lib/cleanup/*: cleanup tasks
src/app/api/cron/watch/route.ts, .github/workflows/watch.yml: watch job
## Admin
src/app/(app)/admin/*: admin pages (URL /admin); src/components/admin/*; src/lib/admin/*, src/lib/actions/admin-*.ts
## Env var names (values never stored)
DATABASE_URL, DIRECT_URL, AUTH_SECRET, APP_URL, CRON_SECRET, ADMIN_EMAILS, ADMIN_ROLES, ANTHROPIC_API_KEY, OPENAI_API_KEY
PAYSTACK_SECRET_KEY, FLUTTERWAVE_SECRET_KEY, FLUTTERWAVE_WEBHOOK_HASH, RESEND_API_KEY, EMAIL_FROM
OPENALEX_API_KEY, OPENALEX_MAILTO, SEMANTIC_SCHOLAR_API_KEY, UNPAYWALL_EMAIL, TERMII_*, BLOB_READ_WRITE_TOKEN, LOCAL_STORAGE_DIR
## Change map
Nav shell: components/app-shell.tsx, sidebar-projects.tsx, user-menu.tsx, app/(app)/layout.tsx
Coin pill: components/coin-pill.tsx, coin-meter.tsx, use-wallet.ts, api/wallet/route.ts
Write flow: projects/[id]/documents/new/{page,details/page}.tsx, components/full-document-setup.tsx, project-details-form.tsx
Project hub: components/project-overview.tsx (tabs, chapter timeline, action bar; chapters from lib/projects/hub-chapters.ts), projects/[id]/{page,layout}.tsx, components/project-view.tsx, project-workspace.tsx, project-toolbar.tsx
Chapter structure: lib/templates/library.ts, lib/full-document/plan.ts, lib/it-report/chapters.ts, lib/work-types.ts
Image export: lib/export/{docx,html,pdf}.ts, lib/figures/*, api/figures/[figureId]/image/route.ts, components/figures-panel.tsx
Plans and billing: lib/billing/{config,defaults,plan-features,gate}.ts, components/pricing-view.tsx, app/(app)/account/{plans,billing}/page.tsx
Cost tracking: lib/billing/{cost,spend-cap}.ts, lib/admin/margin.ts, app/(app)/admin/margin/page.tsx, prisma UsageEvent
