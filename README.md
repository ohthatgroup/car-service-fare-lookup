# Fare Lookup

**Live: [farelookup.vercel.app](https://farelookup.vercel.app)**

A public, community car-service price list. Pick where you're coming from and
where you're going — the top 4 bases are pinned, and every route works both
ways — then add your trip options and get the price.

Seeded with 263 place-to-place fares from printed price sheets dated
May 22, 2023 (Borough Park, Monroe, Monsey, Lakewood + the Borough Park
Flatbush zone grid). Only places are routes — the sheets' pricing rules
(mini-van addition brackets, the airport pickup fee, the zone grid) live in
the database as data and drive the app's logic.

Built free to use for the community by Shimmy Landau, who likes to solve
problems by building things — using LLMs and a bit of creativity.

## What it does

- **Quote wizard** — From → To → price, one step at a time. The price updates
  live as you toggle round trip, mini van, and airport pickup.
- **Price page, built around the driver loop** — get a rate, share it with
  the coordinator, get the next rate. A pinned bar at the bottom holds
  exactly two actions: **Share price** (primary) and **New rate**.
  Modifiers are plain rows, and suggesting a price change is a small muted
  link at the bottom — community maintenance, not part of the loop.
- **Customize price** — one drawer to customize the quote for this ride:
  change the base price (the list price is shown next to it, and only this
  quote changes — nothing is proposed or voted on), add wait (per hour or
  flat), and add custom charges like tolls. Everything rolls into the total,
  the breakdown (which shows the list price next to the custom one), and the
  shared link.
- **Share price** — shares a short link (e.g. `farelookup.vercel.app/s/83`)
  built for WhatsApp: the link preview image *is* the amount, options and
  extras included, and the link opens straight on the quote.
- **Add a price** — for a route that isn't listed, from the Board. It goes
  live right away for everyone.
- **Change a price** — suggest a new price from a small link under any quote. The proposal goes
  to the **Board**, where people vote ▲ Up or ▼ Down: a down vote cancels an
  up vote, tapping your vote again undoes it, and when a proposal's net
  score reaches **10**, the new price applies automatically. Until then the
  current price stays in effect.
- **The + button** — opens a drawer with the sheet notes, how voting works,
  a download link for the original May 2023 price-sheets PDF, and an About
  section with the open-source link above a link to message Shimmy.

## How it's built

- **App:** React with the React Compiler, strict TypeScript and Vite, TanStack Router (quote state lives in
  the address, so old links keep working) and TanStack Query (prices are saved on the phone and work with no
  signal), Tailwind, and a small in-house component kit built to Apple's Human Interface Guidelines.
- **Hosting:** Vercel. Functions in `api/` build the share landing page and the amount preview image.
- **Database:** Supabase (Postgres). Row-level security decides what the public key may do; the private
  ledger is readable only by its owner.
- **Checks:** `pnpm check` (types, lint, unit tests) runs before every commit; CI also runs Playwright in
  WebKit at iPhone size. The pricing tests are locked to the old app's answers.

See `AGENTS.md` for the commands and where things live.

## License

MIT — see `LICENSE`.

### Live rental report links

Apply the live rental report migration. Configure a dedicated random 32-byte hex `FARELOOKUP_REPORT_READ_KEY`
in the Vercel server environment and store only its SHA-256 digest in the private
`farelookup_private.report_read_key` table (the single row uses `id = true`). No Supabase administrator key is needed
(never `VITE_*`). The server-only RPC selects the owner and exact original rental period from the existing share code.
Eligible links keep their old URL and refresh on open and once a minute while visible. Customer-filtered rental links only refresh jobs for their saved customer selection. Older links naming exactly one
matching customer can also refresh; older links that only have a customer count stay frozen, as do non-rental reports. If the server key or migration is not ready, existing links continue to
show their saved report with its original timestamp. Turning a share off still revokes the same code.
