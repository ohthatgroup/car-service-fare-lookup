# FareLookup

A public car-service price list (anyone) plus Shimmy's private driver ledger (Google sign-in, owner only).
React + strict TypeScript + Vite, TanStack Router and Query, Tailwind, Supabase Postgres. Hosted on Vercel.

## Commands
- `pnpm dev` runs the app. `pnpm check` runs typecheck, lint and unit tests (also the pre-commit hook).
- `pnpm e2e` runs Playwright in WebKit at iPhone size. Browsers are installed in CI; screenshots land in `test-results/screens`.
- `pnpm build` must pass before a push. Vercel builds a preview for every branch.

## Where things live
- `src/features/<feature>/`: one folder per feature; import other features only through their `index.ts`.
- `src/features/pricing/`: pure pricing. `tests/unit/pricing.parity.test.ts` locks it to the old app's answers; never change an expected value to make a test pass.
- `src/ui/`: the in-house iOS component kit. Build screens from it; follow Apple's Human Interface Guidelines (44 pt targets, system font, Dynamic Type, dark mode).
- `src/lib/database.types.ts`: generated from the live schema. Regenerate it; don't hand-edit the generated part.
- `supabase/migrations/`: every schema change since the ledger, as a new migration file. Each file's version and name match the live database's migration history (`supabase_migrations.schema_migrations`), so `supabase db push` only sends what's new; never rename an applied one. Tables from before the ledger (fares, shares, votes, calc_*) predate migrations: `supabase/schema/live-2026-11-29.sql` is the full schema as it stood.
- `api/`: Vercel functions (share pages, preview images, Aximote).

## Rules
- Quote state lives in the URL with the old parameter names (f, t, trip, mv, ap, gf, gr, gc); old links must keep working.
- Private data is the owner's only: row-level security on every `fl2_*` table. Never use the service key in the browser.
- When an agent makes the same mistake twice, add a test, a lint rule or a script, not more text here.
