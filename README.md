# Academic Research

A research workspace for students and researchers. Users search real academic sources (OpenAlex, enriched by Semantic Scholar and Unpaywall), pick papers into a project, and receive drafts ? paper summaries, literature reviews, background of the study and answers to questions ? written only from the papers they selected, with every citation checked against the retrieved text.

The living product brief, rules and phase plans are in [`cursor.md`](cursor.md). Read it before making product or copy changes.

## What the app does

- **Phase 1 (complete)**: email/password accounts with "Remember me" and password reset; Google sign-in; topic-first projects (typing a topic opens or creates a project); OpenAlex search with stored history; one-click paper picks; light/dark theme and adjustable text size.
- **Phase 2 (complete in code; needs API keys for live drafting)**: drafting routed across Claude Opus (long, accuracy-critical synthesis) and Claude Sonnet (summaries, Q&A, extraction, edits, checks and other high-volume work), with no OpenAI dependency; retrieval over the picked papers and uploads with Postgres full-text search (optional hybrid with pgvector embeddings when an OpenAI key is set); streaming drafting endpoints and an output page; citation validation; maths typeset with KaTeX; search filters (date, continent, country, Nigerian zones and states, type, language, subject, citations, open access, sort); voice input; trending topics by country; a scientists and recent research showcase on the auth screens; project pin/hide/delete menu; welcome greeting with name formatting; loading indicator.
- **Phase 3 (in progress)**: plans and coins, project brief, uploads, IT report, PDF export and Paystack. **3A is built**: Free / Student / Pro plans and coin costs in config (seeded into the database), a server-side coin gate on every drafting entry point (charged only when a draft completes), a coin meter in the header, a plans page, topic limits, email verification for email/password accounts and a development-only plan switcher on `/account`. **3B is built**: a "Project details" brief on each project (describe it in your own words or fill in fields, then confirm), used in drafting with visible placeholders for missing details; optional per-request instructions; locked document, IT report, export and upload options on Free with an upgrade screen; and a fix for linking Google sign-in to unverified email accounts. **3C is built** (needs `BLOB_READ_WRITE_TOKEN` to run): a Files section on each project for Student and Pro (PDF and images; Pro also DOCX, PPTX, TXT, MD, CSV, XLSX) with private storage, checks on type, size, monthly count and storage, background text extraction, an extracted-text preview, and uploads used as citable sources ("Unpublished document: ?") in drafts and answers; a storage bar on `/account`; and a public `/privacy` page. **3D is built**: "Write my IT report" (Student and Pro, about 35 coins) drafts a five-chapter industrial training report from the confirmed project details, uploaded files (for example logbook photos) and, optionally, selected papers, with placeholders instead of invented facts; each chapter can be rewritten with optional instructions (about 5 coins), keeping earlier versions; large photos are downscaled before reading. See "Phase 3" in `cursor.md`.
- **Work types and guided flows**: home asks "What are you working on?" (12 work types, from general research to a PhD thesis), and the work type shapes every document. Research types go to search results, where filters sit in a sticky toolbar above the results. **IT report** and **PowerPoint presentation** (Student and Pro) open a guided page instead. An IT report project with no picked papers finds up to five background papers on OpenAlex automatically. A presentation is built from the user's uploaded documents into a real `.pptx` (title, content slides with speaker notes, Source and closing slides), with an in-app slide preview and a download link. Uploaded files count as sources for every next step, and outputs interrupted for more than 15 minutes are marked failed with "Try again".

Two product rules matter for every change: nothing about a paper may be invented (all metadata comes from API responses), and user-facing text is formal British English that never mentions AI, models or providers. User-facing text never says "draft" (documents are "written" or "prepared"), and coins appear only in the header meter. The single permitted disclosure on documents is "Prepared automatically from your selected sources. Review before use." References default to APA 7 (Harvard optional per project).

## Tech stack

- Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4. This Next.js version has breaking changes from older releases: read the guides in `node_modules/next/dist/docs/` before writing framework code (see `AGENTS.md`).
- Prisma 7 with `@prisma/adapter-pg`; the client is generated into `src/generated/prisma`.
- Postgres on Neon: full-text search (generated `tsvector` + GIN index) for retrieval; the pgvector extension is installed for optional embeddings (local Docker alternative in `docker-compose.yml`).
- Auth.js v5 (beta) with JWT sessions: credentials and Google.
- `@anthropic-ai/sdk` for drafting (Claude Opus and Sonnet only); `openai` is kept for optional embeddings and is not used currently; `unpdf` for PDF text extraction.
- `@vercel/blob` (private store) for uploaded files; `mammoth`, `jszip` and `exceljs` to read DOCX, PPTX and XLSX.
- `pptxgenjs` to build PowerPoint presentations.
- `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `katex` for rendering drafts.
- Resend for password-reset and email-verification email (optional in development).
- Vitest for tests.

## Prerequisites

- Node.js 20 or later and npm.
- Git access to the private repository `Nwamprosper/academic-research`.
- A Neon Postgres project (pgvector is available on Neon; the first migration enables it). Alternatively Docker for a local `pgvector/pgvector:pg16` database.
- Optional: a Google Cloud OAuth client, an Anthropic API key (for drafting), a Resend account, a private Vercel Blob store (for uploads). An OpenAI key is not needed.

## Setup

1. Clone and install:

   ```bash
   git clone https://github.com/Nwamprosper/academic-research.git
   cd academic-research
   npm install
   ```

   `npm install` also runs `prisma generate`.

2. Copy `.env.example` to `.env` and fill it in. Every variable is commented there.
   - `DATABASE_URL`: the **pooled** Neon connection string (host contains `-pooler`), with `sslmode=require&channel_binding=require&connect_timeout=30`.
   - `DIRECT_URL`: the same URL **without** `-pooler`, used only by the Prisma CLI for migrations.
   - `AUTH_SECRET`: generate with `npx auth secret` (or `openssl rand -base64 32`).
   - `APP_URL`: `http://localhost:3000` locally; the public URL in production.
   - Google sign-in (optional): create an OAuth client of type "Web application" in Google Cloud Console, add the redirect URI `http://localhost:3000/api/auth/callback/google` (and the production equivalent), then set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. While the consent screen is in Testing, only listed test users can sign in.
   - Optional but recommended: `OPENALEX_MAILTO` and `UNPAYWALL_EMAIL` (a real contact email; Unpaywall rejects placeholders and is skipped when empty), `OPENALEX_API_KEY`, `SEMANTIC_SCHOLAR_API_KEY`.
   - Drafting: `ANTHROPIC_API_KEY` only (model ids `ANTHROPIC_MODEL_OPUS` / `ANTHROPIC_MODEL_SONNET` are optional; defaults live in `src/lib/ai/models.ts`). Without it the rest of the app works and drafting shows a neutral "temporarily unavailable" message. Check the key and model ids without printing secrets: `npx tsx --conditions=react-server scripts/check-anthropic.ts`. `OPENAI_API_KEY` is optional and not used currently (setting it adds embeddings and hybrid retrieval).
   - Uploads (optional): `BLOB_READ_WRITE_TOKEN` from a Vercel Blob store created with **private** access. In production without it the Files section shows "File uploads are not set up yet." and nothing else is affected. Locally no webhook is needed: the browser's completion call finalises each upload.
   - Development storage: when `BLOB_READ_WRITE_TOKEN` is empty and the app is not running in production (`npm run dev`), uploads and PDF exports are saved in `.local-storage/` in the project folder (git-ignored; set `LOCAL_STORAGE_DIR` to use another folder) and the Files section notes "Development storage: files are saved on this computer." Delete the folder to clear them. Files saved this way are not visible once a Blob token is set.
   - Email (optional): `RESEND_API_KEY` and `EMAIL_FROM`. Without them, password-reset and email-verification links are logged on the server and shown on the page in development (the forgot-password page, or the "Resend link" banner in the app).

3. Apply the database migrations and seed the plan and coin-cost rows:

   ```bash
   npm run db:deploy
   npm run db:seed-billing
   ```

   Seeding is optional (missing rows are inserted from `src/lib/billing/defaults.ts` on first use) and never overwrites values edited in the database; `npm run db:seed-billing -- --reset` restores the defaults.

4. Start the dev server and open http://localhost:3000:

   ```bash
   npm run dev
   ```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server (Turbopack) |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` / `npm run test:watch` | Vitest, once / in watch mode |
| `npm run db:deploy` | Apply `prisma/migrations` to the database |
| `npm run db:seed-billing` | Insert missing `PlanConfig` / `ActionCost` rows from `src/lib/billing/defaults.ts` (`-- --reset` restores all defaults) |
| `npm run db:migrate` | Create a migration after editing `prisma/schema.prisma` (development database only) |
| `npm run db:generate` | Regenerate the Prisma client into `src/generated/prisma` |
| `npm run db:up` | Start the optional local Postgres container |

## Project structure

```text
prisma/
  schema.prisma          Data model (users, projects, papers, searches, documents, chunks, drafts, usage)
  migrations/            SQL migrations (the pgvector extension, HNSW index, generated tsvector column and GIN index are hand-written SQL)
src/
  auth.ts                Auth.js configuration (credentials + Google)
  app/
    (app)/               Signed-in shell: home, projects, searches, outputs, papers, account, plans
    (auth)/              Login, register, forgot/reset password, verify email
    api/                 Auth.js, streaming drafting routes (including IT report and presentation), .pptx download, uploads, file download, wallet, showcase feed
    privacy/             Public privacy notice
    globals.css          Design tokens (CSS variables) for light and dark themes
  components/            UI components (ui.tsx primitives, filters, next-step bar, output page, loader, ...)
  lib/
    academic/            OpenAlex, Semantic Scholar, Unpaywall, filters, regions, trending, recent research
    actions/             Server actions (auth, projects, search, papers, drafting, project menu, email verification, dev plan tools, project brief, locked features, uploads)
    auth/                Email verification tokens, disposable email domains
    brief/               Project brief fields, validation and extraction
    billing/             Plan and coin defaults, config reader, pure gate rules, gate (wallet, reserve, charge), cost estimates, lock states
    ai/                  Provider clients, task routing (models.ts: Opus / Sonnet), prompts, citations, optional embeddings
    rag/                 Ingestion, PDF extraction, chunking, retrieval (full text, optional hybrid), context building
    generation/          Drafting pipeline, storage, streaming, rendering, Markdown/KaTeX
    it-report/           IT report chapters, chapter rewrites, background paper search
    presentation/        Slide schema, deck assembly and .pptx builder
    work-types.ts        Work types (what the user is working on) and their mapping
    uploads/             File kinds and names, magic-byte checks, text extraction, private Blob access (with a local folder in development), upload service (prepare, finalise, process, delete)
    copy.ts, copy/       All user-facing text
    data/                Curated showcase data
    db.ts                Prisma client (Neon SSL options)
  generated/prisma/      Generated Prisma client (not committed)
scripts/seed-billing.ts  Seeds plan and coin-cost rows (run with tsx)
cursor.md                Product brief, status and phase plans
```

## Known gotchas

- **Stale Prisma client in the dev server**: after `prisma generate` (or a schema change), Turbopack can keep serving the old client, with errors such as "Unknown field ? for include". Stop the dev server, delete `.next/dev/cache`, and restart.
- **Neon cold starts**: a suspended Neon compute can take several seconds to wake. Add `connect_timeout=30` to both `DATABASE_URL` and `DIRECT_URL` to avoid connection timeouts on the first request or migration.
- **Migration drift**: Prisma cannot express the `vector` extension or the HNSW index, so `prisma migrate dev` may report drift for them. Keep them in the SQL migration; do not let Prisma remove them.
- **PDF access**: many publishers block automated PDF downloads, so most papers are drafted from their abstracts; drafts label this.
- **`npm audit`**: currently reports high-severity advisories in transitive dependencies of `prisma` and `eslint-config-next`. Do not run `npm audit fix --force`; it downgrades Prisma to version 6. See "Open items" in `cursor.md`.

## Security notes

- Never commit `.env` or any real key; only `.env.example` (empty values) is tracked. Rotate any secret that has been shared in chat or logs.
- Every project, search, pick and draft query is scoped by the signed-in user's id; keep this for all new models.
- Every plan check and coin deduction happens on the server (`src/lib/billing/gate.ts`); prices and limits come from the database (seeded from `src/lib/billing/defaults.ts`), never from the client.
- Uploaded files live in a private Blob store; they are streamed only to their owner through `/api/files/[fileId]` (attachment, `nosniff`), and blob URLs and paths are never sent to the client. The real file type is checked from the bytes before anything is processed or charged.
- Paywalled content is never fetched by bypassing publishers; open-access PDFs are downloaded server-side for text extraction only and never served.
- Provider errors, prompts and keys never reach the client; user-facing errors use neutral messages from `src/lib/copy.ts`.
