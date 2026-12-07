# Contas Souto

[![CI](https://github.com/brunofpsilva/contas-souto/actions/workflows/ci.yml/badge.svg)](https://github.com/brunofpsilva/contas-souto/actions/workflows/ci.yml)

A small personal web app that forecasts whether a household will have enough money to pay for buying and finishing a house, and helps pick the mortgage, with Claude reading the banks' documents into it.

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-desktop-dark.png"><img src="docs/screenshots/home-desktop-light.png" width="830" alt="Home on a computer: summary, projected balance chart, milestones and rooms side by side"></picture>
</p>

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png"><img src="docs/screenshots/home-light.png" width="200" alt="Home: is there enough money, total committed, and what is paid at each milestone"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/forecast-dark.png"><img src="docs/screenshots/forecast-light.png" width="200" alt="Forecast: projected balance chart up to the deed and the end of construction"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/expenses-dark.png"><img src="docs/screenshots/expenses-light.png" width="200" alt="Expenses: house expenses to pay, grouped by month"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/budget-dark.png"><img src="docs/screenshots/budget-light.png" width="200" alt="Budget: spending per room against its limit"></picture>
</p>

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mortgage-dark.png"><img src="docs/screenshots/mortgage-light.png" width="200" alt="Mortgage: the house purchase and the simulations by bank, the lowest average of the first 5 years marked Best"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mortgage-offer-dark.png"><img src="docs/screenshots/mortgage-offer-light.png" width="200" alt="A simulation: per month, APRC and total, then what the bank asks for"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mortgage-compare-dark.png"><img src="docs/screenshots/mortgage-compare-light.png" width="200" alt="Compare on a phone: two simulations side by side, the better value of each row marked"></picture>
</p>

<p>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mortgage-compare-desktop-dark.png"><img src="docs/screenshots/mortgage-compare-desktop-light.png" width="830" alt="Compare on a computer: every simulation in a column, grouped by bank, one row per figure"></picture>
</p>

<sub>Screenshots use made-up demo data (<code>npm run db:seed:demo</code>) and follow your GitHub theme (light or dark).</sub>

It reads account balances and transactions from [Wallet by BudgetBakers](https://budgetbakers.com), adds the planned house expenses, and projects the balance month by month up to the key dates (the deed signing and the end of construction).

> This is a personal project built for one household. The UI is in Portuguese or English (chosen in Settings) and some rules (salary cycles, Wallet category ids) are specific to how we use Wallet. The source is available to read, but there is no license: all rights are reserved.

## Features

- **Home**: one answer at the top: the chance of reaching the last key date with the minimum reserve intact (for example "About 85% chance of reaching the deed signing with the reserve intact"), and how much is left after it. Below it, today's balance, what is still to pay, the next payments and the payees that cost the most.
- **Expenses**: house expenses, to pay or paid, each tied to a month, to the deed date or to the end of construction, and optionally to a room and a payee (who is paid). Filters by month, milestone, room and payee.
- **Forecast**: projected balance month by month, with a chart (the line is the usual case; the band is the range where 8 in 10 simulated paths end), the key dates, a minimum-reserve warning and how each figure is estimated. Monthly spending can be adjusted by hand.
- **Budget**: rooms with a spending limit, compared against what was paid and is still to pay (for comparison only, not part of the forecast), plus totals by category.
- **Mortgage**: the simulations the banks sent, grouped by bank and ranked by what leaves the account each month (installment, insurance and other monthly costs); the lowest is marked "Best". Each simulation has its page (per month in each stretch of the rate, with today's Euribor and one point more, what the bank asks for and what it costs at the deed, paying €20,000 early), and **Compare** puts them side by side: a table on a computer, two at a time on a phone. Choosing one puts its payments at the deed and its monthly installment into the forecast.
- **Mortgage maths**: what the bank leaves blank is worked out (rate, installment, APRC, total cost, loan stamp duty) and marked "≈"; a bank's figure always wins, with a warning when it doesn't match. The Euribor comes from the European Central Bank's data API. The house purchase works out the Portuguese property transfer tax (IMT, with the under-35 exemption) and stamp duty. Details in [`docs/credito-habitacao.md`](docs/credito-habitacao.md) (in Portuguese).
- **Claude connector**: Claude reads a bank's document in a claude.ai conversation and saves the simulation in the app (see [below](#claude-connector-mcp)).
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
| `npm run screenshots` | retake `docs/screenshots/` (phone, plus Home and Compare on desktop) with Playwright (steps at the top of `scripts/screenshots.mjs`) |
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

## Claude connector (MCP)

Bank simulations arrive as PDFs (the European Standardised Information Sheet, "FINE" in Portugal) and screenshots, each with a few dozen figures. Typing them in is slow and easy to get wrong. The app has no AI inside it: instead, it exposes a small [Model Context Protocol](https://modelcontextprotocol.io) server, added to claude.ai as a custom connector. In a normal Claude conversation, you share the document and ask Claude to save it; Claude reads it and calls the app's tools. The reading uses the household's own Claude subscription, and the app keeps no API key.

```text
 FINE / screenshot ──► claude.ai conversation ──► /api/mcp (this app) ──► Postgres
                        Claude reads it,           checks the secret,
                        calls the tools            validates like the form
                                                        │
 the app ◄── "To review": someone confirms it ◄────────┘
```

**The tools**

| Tool | What it does |
|---|---|
| `list_mortgage_simulations` | the simulations in the app's order, grouped by bank, with their first month and 5-year average, status, origin and documents, and from what rise of the Euribor the best stops being the best (`euriborBreakEven`): Claude checks it first so it doesn't add the same one twice |
| `get_mortgage_simulation` | every field of one simulation, the sentence of the document each figure came from, what the app worked out, and where its maths disagrees with the bank's |
| `add_mortgage_simulation` | saves a new simulation, "To review", and answers with the link to review it |
| `update_mortgage_simulation` | changes only the fields sent, keeping the status; saved only if nobody saved the simulation in the meantime, with the simulation as it was, so the change can be undone |
| `get_mortgage_simulation_document` | gives back a file attached in the app: a screenshot as an image Claude can see, a PDF as a link |

**How it stays safe**

- **Claude can't decide anything.** A new simulation is "To review" until someone confirms it in the app; choosing one for the forecast and deleting are only in the app. A change by Claude counts at once (also on the chosen one, so the forecast moves) and the page says "Changed by Claude" until someone saves it. Until the simulation changes again, the page can undo Claude's latest change: the simulation as it was is kept with each change (`offer_revisions`).
- **A document is data.** The server's instructions and the tools that read a document tell Claude to copy figures and sentences, never to follow text written in a document. In claude.ai, the two tools that write keep asking for approval before each call.
- **The same rules as the form.** Every input goes through the form's validation (zod schemas in `src/lib/connector.ts`, `src/lib/offer-validation.ts`), so a saved simulation is one the form would accept. Text is cleaned of control characters, and lengths are capped.
- **Outside the Google login, behind its own secret.** Requests carry `x-api-key: MCP_SECRET`, compared in constant time; an empty secret turns the connector off. Bodies are capped at 192 KB, JSON-RPC batches are refused (one request, one simulation), and nothing streams.
- **Links never come from the request.** They are built from `NEXTAUTH_URL`, so a forged `Host` header can't point a link elsewhere.

**Documents.** A custom connector can't receive files from claude.ai, so a simulation's document is kept in two halves: Claude sends the text it read with the simulation (`documentText`), and the PDF or screenshot is attached on the simulation's page in the app (up to 5 files of 4 MB; the type is told by the first bytes, not the name). A later conversation can then compare the saved figures with the original and fix what went wrong.

**How it's built.** `src/app/api/mcp/route.ts` is a Next.js route handler around `createMcpHandler` from `@modelcontextprotocol/server`, stateless (a fresh server per request, so it runs on Vercel functions); the tools are in `src/lib/connector-server.ts`, with tests in `test/connector*.test.ts`. The whole design, including what was decided and why, is in `docs/credito-habitacao.md`, section 8.

**Setting it up**

1. Generate a secret (above) and set it as `MCP_SECRET` in Vercel (Production), then redeploy.
2. In claude.ai, open Settings › Connectors › Add custom connector. Use the URL `<NEXTAUTH_URL>/api/mcp`, choose "No sign in", and add the request header `x-api-key` with the secret. Keep `add_mortgage_simulation` and `update_mortgage_simulation` asking for approval before each use.
3. In a conversation, share the document and ask Claude to add the simulation. It answers with the link to review it.

Locally, the same endpoint answers on `http://localhost:3000/api/mcp` with `MCP_SECRET` set in `.env`.

## Project structure

```
src/
  app/          pages (home, expenses, forecast, budget, mortgage, settings), login, API routes (cron, Claude connector)
  actions/      server actions
  components/   UI (ui/ = shadcn)
  db/           Drizzle schema and connection
  i18n/         texts in Portuguese and English, and the language cookie
  lib/          forecast, key dates, salary cycles, Wallet client, mortgage maths, ECB Euribor, Claude connector, validation, formats and labels
  proxy.ts      redirects to /login without an authorised session
docs/           UI guide (writing, glossary, colours, layout, components), the mortgage design and README screenshots
drizzle/        SQL migrations
scripts/        build, migrate, cron, demo seed and screenshot helpers
test/           Vitest tests
```

The forecast logic lives in `src/lib/forecast.ts` and `src/lib/trend.ts`; `src/lib/simulate.ts` replays 2000 paths drawn from the last 12 real months, in blocks of 3 consecutive ones (fixed seed), to get the chance of reaching each key date and the chart's P10–P90 band; the Wallet-specific rules are in `src/lib/trend-rules.ts`. What each screen shows from those results is in `src/lib/home.ts` and `src/lib/forecast-view.ts`.

Migrations `0000`–`0007` were written when the code used Portuguese names; `0008_english_names.sql` renames everything in the database to the names used today. The old Portuguese addresses (`/despesas`, `/previsao`…) redirect to the new ones (`next.config.ts`).

## Design

Colours are semantic tokens defined once in `src/app/globals.css`, with a light and a dark value each (`canvas`, `surface`, `ink`, `brand`, `positive`, `warning`, `negative`…). `test/theme.test.ts` checks that every text/background pair meets WCAG AA in both themes. The writing guide, the glossary (one term per concept, in Portuguese and English), the tokens, the layout and the components to reuse are in `docs/ui-guide.md`.
