# Academic Research

Research workspace: accounts, OpenAlex-backed paper search with Semantic Scholar and Unpaywall enrichment, and per-user projects. See `cursor.md` for the product brief.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env` and set at least:
   - `DATABASE_URL` — Neon connection string, e.g. `postgresql://USER:PASSWORD@ep-xxxx-pooler.REGION.aws.neon.tech/DBNAME?sslmode=require&channel_binding=require`
   - `AUTH_SECRET` — `npx auth secret` or `openssl rand -base64 32`
   - `OPENALEX_MAILTO`, `UNPAYWALL_EMAIL` — a real email address (Unpaywall rejects placeholders)
   - Optional: `DIRECT_URL` (Neon non-pooled URL, used only by Prisma CLI for migrations)
3. `npm run db:deploy` — applies `prisma/migrations` to the database.
4. `npm run dev` and open http://localhost:3000.

Without `RESEND_API_KEY` and `EMAIL_FROM`, password-reset links are logged on the server and shown on the forgot-password page in development.

## Scripts

- `npm run typecheck`, `npm run lint`, `npm run build`
- `npm run db:generate` — regenerate the Prisma client into `src/generated/prisma`
- `npm run db:migrate` — create a new migration after editing `prisma/schema.prisma`
