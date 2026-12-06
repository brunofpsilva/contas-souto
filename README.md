# Contas Souto

[![CI](https://github.com/brunofpsilva/contas-souto/actions/workflows/ci.yml/badge.svg)](https://github.com/brunofpsilva/contas-souto/actions/workflows/ci.yml)

A small personal web app that forecasts whether a household will have enough money to pay for buying and finishing a house.

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-desktop-dark.png"><img src="docs/screenshots/home-desktop-light.png" width="830" alt="Home on a computer: summary, projected balance chart, milestones and rooms side by side"></picture>
</p>

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png"><img src="docs/screenshots/home-light.png" width="200" alt="Home: is there enough money, total committed, and what is paid at each milestone"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/forecast-dark.png"><img src="docs/screenshots/forecast-light.png" width="200" alt="Forecast: projected balance chart up to the deed and the end of construction"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/expenses-dark.png"><img src="docs/screenshots/expenses-light.png" width="200" alt="Expenses: house expenses to pay, grouped by month"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/budget-dark.png"><img src="docs/screenshots/budget-light.png" width="200" alt="Budget: spending per room against its limit"></picture>
</p>

<sub>Screenshots use made-up demo data (<code>npm run db:seed:demo</code>) and follow your GitHub theme (light or dark).</sub>

It reads account balances and transactions from [Wallet by BudgetBakers](https://budgetbakers.com), adds the planned house expenses, and projects the balance month by month up to the key dates (the deed signing and the end of construction).

> This is a personal project built for one household. The UI is in Portuguese or English (chosen in Settings) and some rules (salary cycles, Wallet category ids) are specific to how we use Wallet. The source is available to read, but there is no license: all rights are reserved.

## Features

- **Home**: one answer at the top: the chance of reaching the last key date with the minimum reserve intact (for example "About 85% chance of reaching the deed signing with the reserve intact"), and how much is left after it. Below it, today's balance, what is still to pay, the next payments and the payees that cost the most.
- **Expenses**: house expenses, to pay or paid, each tied to a month, to the deed date or to the end of construction, and optionally to a room and a payee (who is paid). Filters by month, milestone, room and payee.
- **Forecast**: projected balance month by month, with a chart (the line is the usual case; the band is the range where 8 in 10 simulated paths end), the key dates, a minimum-reserve warning and how each figure is estimated. Monthly spending can be adjusted by hand.
- **Budget**: rooms with a spending limit, compared against what was paid and is still to pay (for comparison only, not part of the forecast), plus totals by category.
- **Settings**: key dates, minimum reserve, which Wallet accounts count, a manual balance update, theme (system, light or dark), language (Portuguese or English) and sign out.
- Income and monthly spending are estimated from the last 12 months of real Wallet transactions.
- Every text is in `src/i18n/` (`pt.ts` and `en.ts`, with the same keys); dates and amounts follow the language too.
- Google login restricted to an email allow-list; installable as a PWA, designed for phones first. On an iPhone: open it in Safari, then Share → Add to Home Screen. It opens without the Safari bar, with a launch screen in the light or dark theme, and reloads the data when it comes back after 5 minutes or more in the background.

## Stack

Next.js 16 (App Router, TypeScript) · Postgres + Drizzle ORM · next-auth v4 (Google) · Tailwind 4 + shadcn/ui · Recharts · Vitest · Node 24.

Hosted on Vercel, with Postgres on Neon and an hourly sync triggered by GitHub Actions.

## Getting started

```bash
npm install
cp .env.example .env     # fill in the values
npm run db:migrate       # create the tables in DATABASE_URL
npm run dev              # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | development server |
| `npm test` | tests (Vitest) |
| `npm run typecheck` | type check |
| `npm run lint` | ESLint |
| `npm run db:generate` | new migration after changing `src/db/schema.ts` |
| `npm run db:migrate` | apply migrations in `drizzle/` |
| `npm run db:seed:demo` | wipe a **local** database and fill it with made-up demo data (refuses any other host) |
| `npm run db:studio` | browse the database |
| `npm run screenshots` | retake `docs/screenshots/` (phone, plus Home on desktop) with Playwright (steps at the top of `scripts/screenshots.mjs`) |
| `npm run cron:sync` | ask the app at `APP_URL` to sync, like the cron does |

## Environment variables

See `.env.example`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (SSL is used automatically outside a private network) |
| `NEXTAUTH_URL` | public URL of the app, no trailing slash |
| `NEXTAUTH_SECRET` | signs the session cookie |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth client (redirect URI: `<url>/api/auth/callback/google`) |
| `ALLOWED_EMAILS` | comma-separated emails allowed to sign in |
| `WALLET_API_TOKEN` | Wallet API token (Premium plan), server-side only |
| `FIXED_SALARIES` | optional fixed monthly salaries, `Name:amount,Name:amount`; empty means salaries are estimated from transactions (the old name `SALARIOS_FIXOS` still works) |
| `CRON_SECRET` | shared secret for `POST /api/cron/sync` |
| `MCP_SECRET` | secret of the Claude connector (`/api/mcp`), sent in the `x-api-key` header; empty turns the connector off |
| `APP_URL` | app URL, used only by the cron and `npm run cron:sync` |

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Deploy

1. Create a Postgres database and set `DATABASE_URL`.
2. Import the repo in Vercel and add the environment variables to Production. Production builds run the migrations before `next build` (`scripts/build.mjs`); preview builds never touch the database.
3. Add the production URL to the Google OAuth client.
4. In GitHub, add the `APP_URL` and `CRON_SECRET` repository secrets. The workflow in `.github/workflows/sync-wallet.yml` calls `POST /api/cron/sync` every hour.

## Claude connector

Claude reads a bank's mortgage simulation (a FINE, a screenshot) in a claude.ai conversation and saves it in the app through a remote MCP server at `/api/mcp`. A simulation saved this way is «Por rever» until someone confirms it in the app. The connector has five tools: `list_mortgage_simulations`, `get_mortgage_simulation` and `get_mortgage_simulation_document` to read, `add_mortgage_simulation` to add one and `update_mortgage_simulation` to change one. Claude saves the text it read from the document with the simulation; the file itself (a PDF, a print) is attached on the simulation's page in the app, since a custom connector can't receive files. A later conversation reads both to check a simulation: a print comes back as an image, a PDF as a link to attach to the conversation. A change counts at once and keeps the status (on the chosen simulation, the forecast changes too); the page then says "Alterada pelo Claude". Nothing chooses or deletes a simulation (`docs/credito-habitacao.md`, section 8).

1. Generate a secret (above) and set it as `MCP_SECRET` in Vercel (Production), then redeploy.
2. In claude.ai, open Settings › Connectors › Add custom connector. Use the URL `<NEXTAUTH_URL>/api/mcp`, choose "No sign in", and add the request header `x-api-key` with the secret. Keep `add_mortgage_simulation` and `update_mortgage_simulation` asking for approval before each use, so a document can't add or change a simulation by itself.
3. In a conversation, share the document and ask Claude to add the simulation. It answers with the link to review it (built from `NEXTAUTH_URL`, never from the request).

Locally, the same endpoint answers on `http://localhost:3000/api/mcp` with `MCP_SECRET` set in `.env`.

## Project structure

```
src/
  app/          pages (home, expenses, forecast, budget, settings), login, API routes
  actions/      server actions
  components/   UI (ui/ = shadcn)
  db/           Drizzle schema and connection
  i18n/         texts in Portuguese and English, and the language cookie
  lib/          forecast, key dates, salary cycles, Wallet client, validation, formats and labels
  proxy.ts      redirects to /login without an authorised session
docs/           UX/UI redesign notes (glossary, writing guide, design tokens) and README screenshots
drizzle/        SQL migrations
scripts/        build, migrate, cron, demo seed and screenshot helpers
test/           Vitest tests
```

The forecast logic lives in `src/lib/forecast.ts` and `src/lib/trend.ts`; `src/lib/simulate.ts` replays 2000 paths drawn from the last 12 real months, in blocks of 3 consecutive ones (fixed seed), to get the chance of reaching each key date and the chart's P10–P90 band; the Wallet-specific rules are in `src/lib/trend-rules.ts`. What each screen shows from those results is in `src/lib/home.ts` and `src/lib/forecast-view.ts`.

Migrations `0000`–`0007` were written when the code used Portuguese names; `0008_english_names.sql` renames everything in the database to the names used today. The old Portuguese addresses (`/despesas`, `/previsao`…) redirect to the new ones (`next.config.ts`).

## Design

Colours are semantic tokens defined once in `src/app/globals.css`, with a light and a dark value each (`canvas`, `surface`, `ink`, `brand`, `positive`, `warning`, `negative`…). `test/theme.test.ts` checks that every text/background pair meets WCAG AA in both themes. The glossary (one term per concept), the writing guide and the tokens are documented in `docs/redesenho-ux.md` (in Portuguese, written before the code moved to English names).
