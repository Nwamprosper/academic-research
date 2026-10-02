# Academic Research Web App

AI-powered academic research workspace for students and researchers. Discovery comes first. AI writes only from papers the system has actually retrieved.

Living brief for implementation. Phase 1 is the current build. Later phases are specified so the data model and provider choices do not get redone.

## Product rule

Every paper row comes from a real API response (OpenAlex, Semantic Scholar, or Unpaywall). The app must not invent titles, authors, journals, DOIs, citations, statistics, or findings.

Paywalled papers are never fetched by bypassing the publisher. Show metadata, the abstract when the API provides it, the DOI, and a link to the legitimate source. Open-access PDFs are linked, not mirrored, in Phase 1.

## Phase 1 (build this)

Accounts, paper search, and a per-user project workspace. No LLM calls, no embeddings, no literature-review generation, no results upload, no PDF export, no Paystack checkout.

### Status

- [x] Scaffold: Next.js 16 + TypeScript + Tailwind + Prisma 7; initial migration in `prisma/migrations` (database is hosted Neon; `docker-compose.yml` kept for optional local Postgres)
- [x] Prisma models and Auth.js (register, login, logout, password reset, profile)
- [x] OpenAlex search with Semantic Scholar and Unpaywall enrichment, stored searches
- [x] Projects, search results, paper detail, saved papers, and search history UI
- [x] Apply the migrations to Neon (`npm run db:deploy`) and verify end to end
- [x] UX redesign (see "UX decisions" below): new design system, light/dark, topic-first flow, picks tray, next-step bar, social sign-in

### UX decisions (redesign, Oct 2026)

- **Look**: clean, spacious, minimal (reference mockup: split auth screen, sidebar app shell). Indigo accent, neutral greys, few borders. All colours are CSS variables in `src/app/globals.css` (`:root` and `[data-theme="dark"]`) mapped to Tailwind names (`bg-canvas`, `bg-surface`, `bg-sunken`, `border-line`, `text-ink`, `text-muted`, `text-faint`, `bg-accent`, `text-oa`, `text-paywall`, ...). Components never use raw palette colours for surfaces/text. Default font: Inter (`next/font`), see Display controls.
- **Theme**: light/dark segmented toggle (sun/moon), defaults to OS preference, persisted in `localStorage("theme")`, applied by an inline script in `<head>` before paint (no flash).
- **Display controls**: "Aa" popover next to the theme toggle (app header and auth screens), `src/components/display-menu.tsx`, with a text-size slider plus A−/A+ steps. Small / Default / Large / Extra large sets `html[data-size]` → root font-size 87.5% / 100% / 112.5% / 125%, so every rem-based size scales (never use px font or icon sizes). There is no separate font picker: the typeface follows the size (`--app-font` in `globals.css`): Small → Serif (Source Serif 4), Default → Sans-serif (Inter), Large / Extra large → Modern (Manrope), all via `next/font` (only Inter is preloaded). Only the size is stored (`localStorage("textSize")`) and applied by the pre-paint script (`src/lib/display.ts`); the retired `localStorage("font")` key is removed on load. The project picks column uses a container query (`@4xl`), so at large sizes it falls back to the bottom sheet instead of squeezing results.
- **Trending chips**: under the home search, up to 6 real topics from OpenAlex labelled "Trending" (`src/lib/academic/trending.ts`): works published in the last 30 days grouped by `primary_topic.id`, most-published first. Cached server-side for 24h (`fetch` revalidate), streamed in so the page never waits for it. Long names are shortened for the chip; the full topic name is what gets searched. If OpenAlex fails the chips are hidden; nothing is ever labelled trending without data. Clicking a chip runs it like a typed topic (auto-creates/reuses the project).
- **Logo**: placeholder mark in `src/components/logo.tsx` only; swap it there for the real logo. The app name is never shown as a logo. Tab titles use `APP_NAME` from `src/lib/copy.ts`.
- **Shell**: left sidebar (logo + collapse, "New project" → home search, Home, Projects list with coloured dots, avatar button at the bottom). Avatar opens a menu with Account and Sign out; no name/email in the sidebar. Collapses to a drawer on mobile; desktop collapse persisted in the `sidebar` cookie.
- **Topic-first flow (no manual project creation)**: Home asks "What are you researching today?". Submitting a topic finds the user's project with the same normalized topic (`Project.topicKey`, see `src/lib/topic.ts`) or creates one, runs the search, and opens `/projects/[id]`. A repeated topic within 24h reopens its last unfiltered search instead of calling the APIs again. Rename/delete and search history live in the project's "…" menu; year/open-access filters in a "Filters" popover.
- **Results**: each card shows title, authors, year, venue, access badge, a 3-line preview of the real abstract (expandable, no AI), and a round + button. One click adds the paper to the project (optimistic, becomes a check; click again to remove).
- **Picks**: "Your picks" panel (sticky right column on desktop, bottom sheet on mobile) updates live.
- **Next-step bar**: appears once a paper is picked; chat-style input plus chips (lit review, background, TL;DR, save for now). No AI yet: the first three reply "coming soon", save confirms. All copy lives in `src/lib/copy.ts`.
- **Sign-in form**: "Remember me" checkbox. Checked → 30-day JWT session (`session.maxAge`) and the email is kept in `localStorage("rememberedEmail")` to prefill next time; unchecked → the session cookie is rewritten without an expiry (ends with the browser) and the token carries a hard 24h `expiresAt` checked in the `jwt` callback; the stored email is cleared. Sign-up and OAuth get the 30-day session. Passwords are never stored by the app: fields use `autocomplete="username"` / `current-password` / `new-password` with real form submits so browser password managers offer and save them. Every password field has an in-field show/hide (eye) button.

### Social sign-in

Auth.js providers Google, Facebook, and X (Twitter) alongside credentials; sessions stay JWT (no adapter). A provider is registered only when `AUTH_<PROVIDER>_ID` and `_SECRET` are set; otherwise its button explains it isn't set up yet. OAuth identities are stored in `Account` (provider + providerAccountId). Linking rule (`src/lib/oauth.ts`): an existing user is linked only via a provider-verified email (Google `email_verified`, Facebook); an unverified email is never stored. `User.email` and `User.passwordHash` are optional (X usually shares no email; OAuth users have no password). Forgot-password still works for any account with an email and can add a password to an OAuth account. Callback URLs: `http://localhost:3000/api/auth/callback/{google|facebook|twitter}`.

### Setup

- Repo: `C:\Users\DMTRL\Projects\academic-research`
- Next.js (App Router) + TypeScript + Tailwind + Prisma.
- Local Postgres via `docker-compose.yml` using `pgvector/pgvector:pg16`. App reads `DATABASE_URL`.
- Small UI set (button, input, card, badge): search box, result list, paper detail, project sidebar.

### Data model (`prisma/schema.prisma`)

- **User** — email (optional), name, password hash (optional), image. `plan` defaults to `free`.
- **Account** — OAuth identity (provider, providerAccountId) linked to a user.
- **PasswordResetToken** — hashed token, expiry.
- **Project** — user-owned workspace: title, research topic, normalized `topicKey`, optional description. Created automatically from the home search.
- **Paper** — canonical record, unique on normalized DOI when present, otherwise OpenAlex id. Title, authors (JSON), year, venue, abstract, DOI, landing URL, `isOpenAccess`, `oaPdfUrl`, source ids, cited-by count.
- **SavedPaper** — paper saved into a project, with optional notes.
- **Search** — query text, optional filters (year range, open-access only), tied to user and project.
- **SearchHit** — paper plus rank, so history reopens without calling the APIs again.

Do not add chunk, embedding, document, or payment tables yet.

### Academic search (`src/lib/academic/`)

- **OpenAlex** is the primary search (`/works?search=`). Reconstruct abstracts from `abstract_inverted_index`. Send `mailto` from `OPENALEX_MAILTO`.
- **Semantic Scholar** runs only when `SEMANTIC_SCHOLAR_API_KEY` is set. Merge by DOI: OpenAlex stays the base row; fill a missing abstract or OA PDF URL.
- **Unpaywall** runs only when a hit has a DOI, OpenAlex marks it open access, and no PDF URL was returned. Email comes from `UNPAYWALL_EMAIL`.
- Normalize into one `PaperDraft` before upsert. Store API rank on `SearchHit.rank`.
- Paywalled hits: metadata, abstract, DOI, publisher landing page. `oaPdfUrl` stays null. Label: “Available via publisher or library”. No PDF download.
- Open-access hits: link to the legitimate `oaPdfUrl` in a new tab. Do not proxy or cache PDF bytes.
- Filters: open-access only, year from/to. Default page size 20.

### Accounts and routes

Auth.js credentials against the Prisma user table, plus optional Google / Facebook / X OAuth (see "Social sign-in").

- Register, login, logout.
- Forgot / reset password. Send mail through Resend when `RESEND_API_KEY` and `EMAIL_FROM` are set. In development without those keys, log the reset URL and show it once on the forgot-password page.
- Profile: name, email, plan badge “Free”.

Routes:

- `/` — home: topic search, OpenAlex trending chips, recent topics (signed out: same screen, submitting asks to sign in)
- `/login`, `/register` — split auth screen with Sign in / Sign up tabs and social buttons
- `/projects` — redirects to `/` (projects are listed in the sidebar)
- `/projects/[id]` — latest results for the topic, picks, next-step bar, filters, history, rename/delete
- `/projects/[id]/searches/[searchId]` — same view for an earlier stored search
- `/papers/[id]` — metadata, abstract, source, OA vs paywalled, save-to-project, external links
- `/account` — profile

Every project and paper mutation checks `userId`.

### Phase 1 is done when

A signed-in user can search a topic (which creates the project), see real metadata and legitimate links, tell open-access papers from paywalled ones, save papers into the project, and reopen past searches. A second user cannot see the first user’s projects.

## AI models (later phases)

Provider is the Anthropic API only. Claude Sonnet and Claude Opus are both used; the workload picks the model so routine tasks stay cheaper and synthesis stays accurate.

- **Claude Sonnet** — high-volume, structured work: single-paper summaries, extracting objective / method / findings / limitations, grounded Q&A over a small retrieved context, light edits of an already grounded draft.
- **Claude Opus** — accuracy-critical synthesis: literature reviews, background of study, discussion of findings against selected papers, multi-source gap analysis, and any output where a wrong citation or invented finding is costly.

Both models receive only retrieved, verified sources. Config:

- `ANTHROPIC_API_KEY`
- `ANTHROPIC_MODEL_SONNET`
- `ANTHROPIC_MODEL_OPUS`

## Later phases (do not build in Phase 1)

- RAG summaries, literature review, background of study, PDF export
- Results upload and discussion of findings
- Paystack subscriptions and usage limits

`pgvector` is already the database image so those phases do not require a new database vendor.
