# RunKup

**Runner ID + race registration + race-day operations, in one platform.**
Live at **[runkup.com](https://runkup.com)** · Thai-first, mobile-first, runs inside LINE.

<p>
  <img src="docs/screenshots/home.png" width="64%" alt="RunKup home page">
  <img src="docs/screenshots/event-mobile.png" width="30%" alt="Event page on mobile with route map">
</p>

Thai running events are usually sold through a dozen different sites, and every one asks for the same details again. Your race history ends up scattered across all of them. RunKup gives every runner one permanent **Runner ID** and keeps registrations, results and training in one place. Organizers get the tools to run the event itself, from bib pickup to the medical tent.

---

## What it does

**For runners**
- One permanent Runner ID (`RK-xxxxxx`). Sign in with LINE, Google or email
- Register for races, meetups and virtual runs; upload a payment slip and get an e-bib
- Race history: verified results from RunKup events plus records added by hand
- Training log: import GPX / TCX / FIT files or a full Strava export zip, parsed in the browser
- Social: follow, kudos, comments, feed, inbox, public profile with Open Graph share cards
- PWA with Android share-target, so you can share a `.fit` file from your watch app straight in

**For organizers**
- Distances, quotas, shirt sizes, slip approval, bib assignment, QR check-in, results import (CSV)
- Route builder on a map (GPX or draw), lap calculation, turn-by-turn description built from OSM vector tiles

**Ops Room (race-day control)**
- Stations (water, medical, marshal) on the route, crew rosters with Excel import
- Field check-in by QR with GPS + photo, live control room, incident reporting
- Supply planning (cups, water, ice per station), pack lists and print-ready A3/A4 sheets
- 3D route presentation with replay, embeddable read-only links for sponsors and media
- Volunteer sign-up with a RunKup account, cross-event volunteer pool, independent volunteer teams with invite codes and private payouts

<p>
  <img src="docs/screenshots/events.png" width="64%" alt="Event list">
  <img src="docs/screenshots/home-mobile.png" width="30%" alt="Home on mobile">
</p>

## Stack

| | |
|---|---|
| App | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 |
| Data | PostgreSQL 16 · Drizzle ORM (38 migrations) · Zod validation |
| Maps | MapLibre GL · OpenFreeMap vector tiles · GPX/FIT parsing |
| Auth & messaging | LINE Login + LIFF · Google OAuth · LINE Messaging API · Resend email |
| Tests | Vitest, **191 tests** against a real embedded Postgres through the HTTP API |
| Hosting | Self-hosted Linux VM · systemd · Caddy behind Cloudflare · backups every 6 h |

## Design decisions

Key decisions are written up as ADRs (in Thai) in [`docs/adr`](docs/adr). The domain language is in [`GLOSSARY.md`](GLOSSARY.md).

- **[0001](docs/adr/0001-runner-id-is-not-national-id.md)** Runner ID is not the national ID. That keeps us PDPA-friendly, works for foreigners, and lets a deleted account be anonymised without breaking race results
- **[0002](docs/adr/0002-payments-go-directly-to-organizer.md)** Payments go straight to the organizer, so the platform never holds runners' money
- **[0003](docs/adr/0003-organizer-is-a-role-not-an-account.md)** Organizer is a role, not a separate account type
- **[0004](docs/adr/0004-runops-via-signed-api-and-sso.md)** → **[0005](docs/adr/0005-ops-room-native-in-runkup.md)** We first integrated an external ops system through a signed API and SSO, then rebuilt it natively once the boundary started to hurt

## Testing approach

There's a single test seam: the public HTTP API (`/api/v1/*`) running against a real PostgreSQL that the test harness starts on its own. Nothing is mocked except third-party providers (LINE, Google, Strava, OSM), and each of those has a deterministic mock mode.

```bash
npm install
npm test          # boots embedded Postgres + next dev, runs the suite
```

## Run locally

```bash
cp .env.example .env      # fill DATABASE_URL, ENCRYPTION_KEY, JOB_SECRET
npm install
npm run db:dev            # embedded Postgres on :54328
npm run db:migrate
npm run dev               # http://localhost:3140
# optional sample data: register a user in the UI, then
npm run admin:grant -- <your-handle>
npx tsx scripts/seed-samples.ts <your-handle>   # sample races, meetups, virtual runs
```

LINE, Google, Resend and Strava keys are optional. Without them those features show as "not enabled".

---

<sub>Source published for portfolio review. © RunKup, all rights reserved.</sub>
