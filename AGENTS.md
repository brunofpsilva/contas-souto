<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Contas Souto: agent instructions

## What this is

A personal Next.js app on Drizzle and Postgres (Neon). It forecasts whether the household can pay the house expenses, from the balances and transactions it reads from Wallet by BudgetBakers.
It also compares mortgage simulations and exposes an MCP connector so Claude can read bank documents into the app.
Overview, environment variables and deploy: `README.md`.

## Commands

- `npm test`: Vitest, the whole suite.
- `npm run typecheck`: `next typegen` and `tsc --noEmit`.
- `npm run lint`: ESLint.
- `npm run db:generate`: new migration in `drizzle/` from `src/db/schema.ts`.
- `npm run db:migrate`: apply the migrations to `DATABASE_URL`.
- `npm run db:seed:demo`: wipe a local database and fill it with made-up data.
- `npm run screenshots`: retake `docs/screenshots/`; steps at the top of `scripts/screenshots.mjs`.

CI (`.github/workflows/ci.yml`) runs `lint`, `typecheck` and `test` on every push and pull request, with no secrets.

## Where things live

- Forecast logic: `src/lib/forecast.ts`, `trend.ts`, `simulate.ts`; Wallet-specific rules in `trend-rules.ts`.
- What each screen shows from the forecast: `src/lib/home.ts`, `src/lib/forecast-view.ts`.
- Mortgage: `src/lib/mortgage*.ts`, `offer-*.ts`, `euribor*.ts`.
- Claude connector: `src/lib/connector*.ts`, route in `src/app/api/mcp/route.ts`.
- Database schema: `src/db/schema.ts`; migrations in `drizzle/`.
- Every visible text: `src/i18n/pt.ts` and `src/i18n/en.ts`.
- Colour tokens: `src/app/globals.css`.
- Full structure: `README.md` → Project structure.

## Rules

- Put business rules and calculations in pure functions in `src/lib/`, with a test in `test/`.
- Put every visible text in `pt.ts` and `en.ts` in the same change. Use the glossary terms.
- Use colours only through the semantic tokens in `src/app/globals.css`. No hex values or Tailwind palette colours in components.
- Keep `test/theme.test.ts` passing: WCAG AA contrast in both themes, and `src/lib/theme.ts` in step with `globals.css`.
- Name things in English in code and in the database.
- Keep the redirects from the old Portuguese routes in `next.config.ts`. Do not remove them.
- Migrations: change `schema.ts`, run `npm run db:generate`, then review the generated SQL. Never edit an existing migration.
- `scripts/build.mjs` applies migrations automatically in the Vercel production build. Before a destructive migration or a rename, stop and ask the user to create a Neon branch.
- `db:seed:demo` wipes the database and refuses any host but localhost. Never bypass that check.
- Connector changes keep every `test/connector-*.test.ts` passing, above all `connector-security.test.ts`.
- Never put secrets or real financial data in code, tests, docs or screenshots. Use the demo seed's made-up data.

## Read before you change

- UI texts or concept names: `docs/ui-guide.md` §1 Writing and §2 Glossary.
- Numbers and dates on screen: `docs/ui-guide.md` §3.
- Colours, type, spacing, layout: `docs/ui-guide.md` §4–6.
- A new piece of UI: `docs/ui-guide.md` §7 Components, to reuse one that exists.
- Anything about the mortgage: `docs/credito-habitacao.md` §2 Decisões and §9 Dados (in Portuguese).

Read only the section you need.

## Done means

- `npm run lint`, `npm run typecheck` and `npm test` pass.
- New logic has new tests.
- `pt.ts` and `en.ts` have the same keys and say the same thing.
- `README.md` is updated if the structure, the commands or the environment variables change.
- Claude Code: before reporting a code change as done, run the `verify` subagent.
- Claude Code: before a commit or a pull request, run the `reviewer` subagent and deal with what it finds.
