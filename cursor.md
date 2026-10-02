# Academic Research Web App

AI-powered academic research workspace for students and researchers. Discovery comes first. AI writes only from papers the system has actually retrieved.

Living brief for implementation. Phase 1 is complete; Phase 2 (grounded AI generation) is planned below and not started. Later phases are specified so the data model and provider choices do not get redone.

## Product rule

Every paper row comes from a real API response (OpenAlex, Semantic Scholar, or Unpaywall). The app must not invent titles, authors, journals, DOIs, citations, statistics, or findings.

Paywalled papers are never fetched by bypassing the publisher. Show metadata, the abstract when the API provides it, the DOI, and a link to the legitimate source. Open-access PDFs are linked, not mirrored, in Phase 1.

## Phase 1 (complete)

Accounts, paper search, and a per-user project workspace. No LLM calls, no embeddings, no literature-review generation, no results upload, no PDF export, no Paystack checkout.

Pushed to the private GitHub repo `Nwamprosper/academic-research`, branch `main`, commit `7aa59db` ("Phase 1: academic research workspace (auth, OpenAlex search, projects, redesigned UI)").

### What is built

- **Stack**: Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4 + Prisma 7 (`prisma-client` generator, output `src/generated/prisma`, `@prisma/adapter-pg`). Auth.js v5 (beta) with JWT sessions.
- **Database**: hosted Neon Postgres. `DATABASE_URL` is the pooled (`-pooler`) URL used by the app; `DIRECT_URL` is the non-pooled URL used only by the Prisma CLI for migrations (`prisma.config.ts` falls back to `DATABASE_URL`). `connect_timeout=30` on the URL avoids Neon cold-start timeouts (locally it is currently only on `DIRECT_URL`; add it to `DATABASE_URL` too). `src/lib/db.ts` maps `sslmode=require` / `channel_binding=require` to node-postgres options so Neon URLs work unchanged. Two migrations in `prisma/migrations`, applied with `npm run db:deploy`. `docker-compose.yml` (`pgvector/pgvector:pg16`) is kept for optional local Postgres.
- **Credentials auth**: register, login, logout, forgot/reset password, profile.
  - **Remember me** checkbox. Checked: 30-day JWT session (`session.maxAge`), email kept in `localStorage("rememberedEmail")` to prefill. Unchecked: the session cookie is rewritten without an expiry (ends with the browser, `makeSessionCookieEphemeral` in `src/lib/actions/auth.ts`) and the token carries a hard 24h `expiresAt` checked in the `jwt` callback; the stored email is cleared. Sign-up and OAuth get the 30-day session.
  - Every password field has an in-field show/hide (eye) button.
  - Password-manager friendly: the app never stores passwords; fields use `autocomplete="username"` / `current-password` / `new-password` with real form submits so browsers offer and save them.
- **Social sign-in**: Google and Facebook keys set locally and redirecting to the provider; X wired but **deferred** (no keys yet, button says "not set up yet"). See "Social sign-in".
- **Topic-first flow**: no manual project creation. Typing a topic on home finds the user's project with the same normalized topic or creates one, runs the search, and opens it.
- **Search**: OpenAlex with Semantic Scholar and Unpaywall enrichment; stored searches and history.
- **Picks**: one-click + on a result adds it to the project, with a live "Your picks" panel (desktop) / bottom sheet (mobile).
- **Next-step bar** with Gen Z copy; the AI options reply "coming soon", "save for now" confirms.
- **Trending topic chips** from OpenAlex (most-published topics in the last 30 days, cached 24h, hidden on failure).
- **Display**: light/dark mode, text-size slider with the font tied to the size (Small = Serif / Source Serif 4, Default = Inter, Large / Extra large = Manrope).
- **Brand**: placeholder logo component; the real logo is pending.
- **Shell**: mockup-based design, sidebar with an avatar-only user menu.
- **Isolation**: every project, search, and saved-paper query or mutation is scoped by `userId`.

### UX decisions (redesign, Oct 2026)

- **Look**: clean, spacious, minimal (reference mockup: split auth screen, sidebar app shell). Indigo accent, neutral greys, few borders. All colours are CSS variables in `src/app/globals.css` (`:root` and `[data-theme="dark"]`) mapped to Tailwind names (`bg-canvas`, `bg-surface`, `bg-sunken`, `border-line`, `text-ink`, `text-muted`, `text-faint`, `bg-accent`, `text-oa`, `text-paywall`, ...). Components never use raw palette colours for surfaces/text.
- **Theme**: light/dark segmented toggle (sun/moon), defaults to OS preference, persisted in `localStorage("theme")`, applied by an inline script in `<head>` before paint (no flash).
- **Display controls**: "Aa" popover next to the theme toggle (app header and auth screens), `src/components/display-menu.tsx`, with a text-size slider plus A−/A+ steps. Small / Default / Large / Extra large sets `html[data-size]` → root font-size 87.5% / 100% / 112.5% / 125%, so every rem-based size scales (never use px font or icon sizes). No separate font picker: `--app-font` in `globals.css` follows the size (Small → Source Serif 4, Default → Inter, Large / Extra large → Manrope), all via `next/font` (only Inter is preloaded). Only the size is stored (`localStorage("textSize")`, applied pre-paint by `src/lib/display.ts`); the retired `localStorage("font")` key is removed on load. The picks column uses a container query (`@4xl`), so at large sizes it falls back to the bottom sheet.
- **Trending chips**: under the home search, up to 6 real topics labelled "Trending" (`src/lib/academic/trending.ts`): works published in the last 30 days grouped by `primary_topic.id`, most-published first. Cached for 24h (`fetch` revalidate), streamed in so the page never waits. Long names are shortened for the chip; the full topic name is searched. If OpenAlex fails the chips are hidden; nothing is labelled trending without data. Clicking a chip runs it like a typed topic.
- **Logo**: placeholder mark in `src/components/logo.tsx` only; swap it there for the real logo. The app name is never shown as a logo. Tab titles use `APP_NAME` from `src/lib/copy.ts`.
- **Shell**: left sidebar (logo + collapse, "New project" → home search, Home, Projects list with coloured dots, avatar button at the bottom). The avatar opens a menu with Account and Sign out; no name/email in the sidebar. Collapses to a drawer on mobile; desktop collapse persisted in the `sidebar` cookie.
- **Topic-first flow**: home asks "What are you researching today?". Submitting a topic (`startResearchAction`) matches `Project.topicKey` (`src/lib/topic.ts`) or creates the project. A repeated topic within 24h reopens its last unfiltered search instead of calling the APIs again. Rename/delete and search history live in the project's "…" menu; year/open-access filters in a "Filters" popover.
- **Results**: each card shows title, authors, year, venue, access badge, a 3-line preview of the real abstract (expandable, no AI), and a round + button. One click adds the paper (optimistic, becomes a check; click again to remove).
- **Next-step bar**: appears once a paper is picked; chat-style input plus chips "Lit review, no cap", "Draft my background", "Give me the TL;DR", "Just vibing, save for now". All copy lives in `NEXT_STEP_COPY` in `src/lib/copy.ts`.

### Social sign-in

Auth.js providers Google, Facebook, and X (Twitter) alongside credentials; sessions stay JWT (no adapter). A provider is registered only when both its ID and secret are set; otherwise its button stays visible and explains it isn't set up yet. OAuth identities are stored in `Account` (provider + providerAccountId). Linking rule (`src/lib/oauth.ts`): an existing user is linked only via a provider-verified email (Google `email_verified`, Facebook); an unverified email is never stored. `User.email` and `User.passwordHash` are optional (X usually shares no email; OAuth users have no password). Forgot-password works for any account with an email and can add a password to an OAuth account.

| Provider | Env vars | Callback URL (swap host for production) |
| --- | --- | --- |
| Google | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | `http://localhost:3000/api/auth/callback/google` |
| Facebook | `AUTH_FACEBOOK_ID`, `AUTH_FACEBOOK_SECRET` | `http://localhost:3000/api/auth/callback/facebook` |
| X | `AUTH_TWITTER_ID`, `AUTH_TWITTER_SECRET` (OAuth 2.0, "Web App") | `http://localhost:3000/api/auth/callback/twitter` |

### Environment (`.env.example`)

- `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon non-pooled, migrations only)
- `AUTH_SECRET`, `APP_URL`
- `AUTH_GOOGLE_*`, `AUTH_FACEBOOK_*`, `AUTH_TWITTER_*` (optional)
- `OPENALEX_MAILTO`, `OPENALEX_API_KEY` (optional), `UNPAYWALL_EMAIL`, `SEMANTIC_SCHOLAR_API_KEY` (optional)
- `RESEND_API_KEY`, `EMAIL_FROM` (optional; in development without them the reset link is logged and shown once)
- `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL_SONNET`, `ANTHROPIC_MODEL_OPUS` (Phase 2, unused now)

### Data model (`prisma/schema.prisma`)

- **User** — email (optional), name, password hash (optional), image. `plan` defaults to `free`.
- **Account** — OAuth identity (provider, providerAccountId) linked to a user.
- **PasswordResetToken** — hashed token, expiry (1h), used-at.
- **Project** — user-owned workspace: title, research topic, normalized `topicKey`, optional description. Created automatically from the home search.
- **Paper** — canonical record, `key` unique (`doi:<normalized doi>` or `openalex:<work id>`). Title, authors (JSON), year, venue, abstract, DOI, landing URL, `isOpenAccess`, `oaPdfUrl`, source ids, cited-by count, `sources`.
- **SavedPaper** — paper saved into a project, with optional notes.
- **Search** — query text, optional filters (year range, open-access only), total results, tied to user and project.
- **SearchHit** — paper plus rank, so history reopens without calling the APIs again.

No chunk, embedding, document, or payment tables yet (Phase 2 adds the first three).

### Academic search (`src/lib/academic/`)

- **OpenAlex** is the primary search (`/works?search=`). Abstracts are reconstructed from `abstract_inverted_index`. Sends `mailto` from `OPENALEX_MAILTO` and `api_key` when `OPENALEX_API_KEY` is set.
- **Semantic Scholar** runs only when `SEMANTIC_SCHOLAR_API_KEY` is set. Merged by DOI: OpenAlex stays the base row; fills a missing abstract or OA PDF URL.
- **Unpaywall** runs only when a hit has a DOI, OpenAlex marks it open access, and no PDF URL was returned. Email from `UNPAYWALL_EMAIL`.
- Results are normalized into one `PaperDraft` before upsert; API rank stored on `SearchHit.rank`.
- Paywalled hits: metadata, abstract, DOI, publisher landing page; `oaPdfUrl` stays null; label "Available via publisher or library"; no PDF download.
- Open-access hits: link to the legitimate `oaPdfUrl` in a new tab. PDF bytes are not proxied or cached.
- Filters: open-access only, year from/to. Page size 20.

### Routes

- `/` — home: topic search, trending chips, recent topics (signed out: same screen, submitting asks to sign in)
- `/login`, `/register` — split auth screen with Sign in / Sign up tabs and social buttons
- `/forgot-password`, `/reset-password`
- `/projects` — redirects to `/` (projects are listed in the sidebar)
- `/projects/[id]` — latest results for the topic, picks, next-step bar, filters, history, rename/delete
- `/projects/[id]/searches/[searchId]` — same view for an earlier stored search
- `/papers/[id]` — metadata, abstract, source, OA vs paywalled, save-to-project, external links
- `/account` — profile, plan badge "Free", usage counts, linked providers

### Open items

- [ ] **Google sign-in**: keys set in local `.env`; the redirect carries the client id and the exact callback URL and reaches Google's sign-in page without errors (Oct 2). Still to do: a full login in a real browser (account created/linked, lands on `/`, shows on `/account`). While the OAuth consent screen is in Testing, only listed test users can sign in.
- [ ] **Facebook sign-in**: keys set in local `.env`; the redirect carries the app id and the exact callback URL and reaches Facebook's login page without errors (Oct 2). Still to do: a full login in a real browser. While the app is in Development mode only app admins/developers/testers can sign in. Cancelling on Facebook returns to `https://localhost:3000/...` (Facebook's cancel URL uses https), which fails locally; harmless, just go back to `/login`.
- [ ] **X sign-in (deferred)**: requirements/keys pending. Keys are kept commented out in local `.env`, so the provider is not registered and the button says "not set up yet". To enable: X developer app with OAuth 2.0 "Web App", callback `http://localhost:3000/api/auth/callback/twitter`, then uncomment `AUTH_TWITTER_ID` / `AUTH_TWITTER_SECRET` (OAuth 2.0 client id/secret) and restart the dev server.
- [ ] **Production OAuth**: add the production callback URLs to each provider and set the `AUTH_*` vars in the host's env.
- [ ] **Real contact email** for `OPENALEX_MAILTO` and `UNPAYWALL_EMAIL` (local `.env` still has `you@example.com`).
- [ ] **Rotate the Neon database password** (it was shared in chat), then update `DATABASE_URL` and `DIRECT_URL`.
- [ ] **Real logo**: replace the placeholder in `src/components/logo.tsx` (and `src/app/favicon.ico`).
- [ ] **Visual QA in a real browser** was not done by agents: light/dark, all four text sizes (and their fonts), mobile picks sheet, and the browser password-manager save/fill prompt.
- [ ] **`npm audit`: 4 high**, all transitive via the `prisma` CLI (dev dependency) → `mysql2`. The suggested `npm audit fix --force` downgrades to Prisma 6, so do not run it; wait for a Prisma patch.
- [ ] **`.env.example`** lists `OPENALEX_API_KEY` twice; keep one. It also doesn't mention `connect_timeout=30` in the Neon URL examples.
- [ ] **Pin `latest` deps**: `resend`, `server-only`, `dotenv` are `"latest"` in `package.json`.

## Phase 2 (next): grounded AI generation

Not started. Goal: turn the picked papers in a project into grounded summaries, a literature review, and a background of study, where every claim traces to a retrieved source.

### 2.1 AI provider and model routing

- Provider: **Anthropic API only** (`@anthropic-ai/sdk`). Env: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL_SONNET`, `ANTHROPIC_MODEL_OPUS`.
- **Claude Sonnet**: high-volume structured work: single-paper summaries, structured field extraction, short grounded Q&A over a small retrieved context, light edits of an already grounded draft.
- **Claude Opus**: accuracy-critical synthesis: literature review, background of study, discussion of findings, multi-source gap analysis, and any output where a wrong citation or invented finding is costly.
- One routing module, `src/lib/ai/models.ts`: a `TaskKind` union (`paper-summary`, `extract-fields`, `qa`, `edit`, `lit-review`, `background`, `discussion`, `gap-analysis`) mapped to `"sonnet" | "opus"` plus per-task `max_tokens` and temperature. Callers ask for a task, never a model id, so model choice per task is changed in one place. Fail clearly at startup of an AI call if the key or model id is missing.
- Both models receive only retrieved, verified sources. Neither may invent papers, authors, journals, DOIs, statistics, or findings.

### 2.2 Wire the next-step bar

- "Lit review, no cap" → literature review (Opus); "Draft my background" → background of study (Opus); "Give me the TL;DR" → summaries of the picked papers (Sonnet). "Just vibing, save for now" stays as is.
- Free-text input: route to grounded Q&A over the picks (Sonnet), or to the closest generation task.
- Results open in a project output view (new route, e.g. `/projects/[id]/outputs/[outputId]`), streamed, with the reference list and source labels. Keep the Gen Z tone for bar copy in `src/lib/copy.ts`; generated academic text stays formal.
- Require at least 1 pick for summaries and a minimum (e.g. 3) for a literature review; explain when there are too few.

### 2.3 RAG pipeline

1. **Ingest** (per picked paper, background job or on-demand with progress): if `isOpenAccess` and `oaPdfUrl` is a legitimate OA URL, download the PDF server-side for text extraction only (respect robots/licences, timeouts, size limits; never bypass paywalls, never serve the bytes to users). Paywalled or failed downloads fall back to **abstract + metadata only**, and the `Document` is marked `source = "abstract"` so outputs label it ("based on abstract only").
2. **Extract** text with page numbers (e.g. `unpdf` / `pdfjs`); strip references section and boilerplate; record extraction status.
3. **Chunk** by section/paragraph (~500–800 tokens, small overlap), keeping `page` and section heading.
4. **Embed** chunks into **pgvector** (`CREATE EXTENSION vector` migration on Neon; Prisma `Unsupported("vector(N)")` column + raw SQL for similarity queries, HNSW index).
5. **Retrieve** per request: embed the task query (topic + task intent), top-k chunks restricted to the project's picked papers, with a per-paper cap so one paper cannot dominate.
6. **Build context**: each chunk wrapped with stable source ids (`[P3:c12 p.5]`) plus paper metadata (authors, year, title, DOI). The prompt lists only these sources.

**Open decision: embedding provider.** Anthropic has no embeddings API. Options: **Voyage AI** (Anthropic's recommended partner; `voyage-3`-class models), **OpenAI embeddings** (`text-embedding-3-small`), or a **local model** (e.g. `bge` / `nomic-embed` via a sidecar). Decide before building step 4; the vector dimension in the migration depends on it. Add the env var for the chosen provider then (e.g. `VOYAGE_API_KEY`).

### 2.4 Grounding and traceability

- Outputs cite **only retrieved papers**: every citation carries paper id + chunk id/page.
- Inline citations (e.g. author–year in the text, mapped from source ids) resolve to a reference list built from `Paper` metadata, never from model text.
- **Validation step** after generation: parse all citations; reject or flag any that point to papers not in the selected set or chunks not in the retrieved context; strip or mark unsupported sentences. If too many fail, regenerate once, then show the output with flags.
- Clear labelling in the UI: **verified sources** (reference list, quoted metadata) vs **AI-generated text**; abstract-only sources marked.
- **Refuse or hedge** when sources are insufficient (too few picks, abstract-only, or retrieval finds nothing relevant): say what is missing instead of filling gaps.
- Structured outputs (JSON schema / tool use) for summaries and extraction so fields can be validated.

### 2.5 Generation types and formats

- **Paper summary** (per paper), three formats:
  - **Basic**: a few plain sentences.
  - **Detailed**: structured fields: objective, research problem, methodology, sample/population, key findings, conclusions, limitations, recommendations, key concepts, key statistics (only those present in the text).
  - **Academic**: introduction, problem, objectives, method, results, discussion, conclusion.
- **Literature review**: agreements, disagreements, themes, trends, methodological differences, research gaps, relationships between studies, all with citations.
- **Background of study**: drafted from the picks with traceability for every paragraph.
- Missing fields are returned as "not reported in the source", never guessed.

### 2.6 Data model additions

- **Document** — one per paper ingestion: `paperId`, `source` (`pdf` | `abstract`), status, page count, extracted-at, error.
- **Chunk** — `documentId`, `index`, `page`, `section`, `text`, `tokenCount`, `embedding vector(N)`.
- **Generation** (output) — `userId`, `projectId`, `task` (TaskKind), `format`, `model`, status, content (markdown/JSON), input paper ids, token usage, cost estimate, validation result, created-at.
- **GenerationCitation** — `generationId`, `paperId`, `chunkId`, `page`, marker in text, valid flag.
- **UsageEvent** — per user: task, model, input/output tokens, created-at; used for future plan limits.
- All queries scoped by `userId` as in Phase 1. Papers and chunks are shared across users (they are public metadata/OA text); generations are private.

### 2.7 Streaming and cost controls

- Stream responses to the UI (route handler with Anthropic streaming), show progress for ingest → retrieve → write → validate.
- Token budgets per task (context cap, `max_tokens`), per-user daily soft limits recorded via `UsageEvent` (enforced by plan in the Paystack phase).
- Cache: reuse a paper's summary for the same paper + format + model + prompt version instead of regenerating; use Anthropic prompt caching for repeated system prompts/context.
- Log failures and model/latency for debugging; no secrets or full prompts in client responses.

### Phase 2 is done when

A user picks papers in a project, chooses TL;DR, lit review, or background, and receives a streamed output in which every citation resolves to a picked paper (with chunk/page), abstract-only sources are labelled, invalid citations are caught, and the output is saved to the project.

## Later phases (after Phase 2)

- **Results and discussion**: upload results (CSV/Excel/tables), AI analysis that separates what the data shows from interpretation, and discussion of findings against the selected literature.
- **PDF export** with academic formatting (headings, citations, reference list).
- **Paystack subscriptions**: free/pro plans, usage limits (from `UsageEvent`), payment history.
