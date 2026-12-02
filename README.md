# LoveScore 💞

A private, real-time scoreboard for two people who love each other. Log little kindnesses (and the occasional snappy moment), keep a running score, unlock rewards, and get a weekly recap — on both phones, with the data locked to the two of you. English and Spanish.

One Node process serves everything — the app, the API and real-time sync — with SQLite storage, no accounts and no third-party services. Clone it, run it wherever you want. (Supabase stays available as an optional managed backend.)

Built with **React 19 + TypeScript + Vite + Tailwind v4 + Motion + Recharts**, shipped as an installable **PWA**.

## Quick path

**Run it yourself (the full app, two phones, real-time):**

```bash
# with Docker
git clone https://github.com/toxykdude/lovescore.git && cd lovescore
docker compose up -d            # http://localhost:3000  (data in the lovescore-data volume)

# or with Node ≥ 22.13 (no Docker, no native modules)
npm ci && npm run build && npm start   # http://localhost:3000  (data in ./data)
```

Open the link on both phones. One of you creates the room and shares the 6-letter code (link or QR); the other joins. That is the whole setup.

**Just want to look?** `npm run dev` starts demo mode with a seeded couple and no backend. The static build also runs on any static host in that mode — https://toxykdude.github.io/lovescore/ is the demo.

**Prefer a managed backend?** Supabase works too: create a project, paste `supabase/all-in-one.sql` into its SQL editor and run it once (Auth → Providers → Email is on by default), then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as **repository secrets** — the Pages workflow passes them into the build, so the next deploy has real sync. Both of you sign up with email, then pair by code. See [Backends](#backends).

## Verify it works

```bash
npm test            # 114 tests: scoring, i18n, recap, export, queue, repository contract ×3, SQL + RLS, server
npm run test:e2e    # 27 browser tests: demo flows, two phones pairing + live sync, offline, WCAG, PWA
```

- [ ] `npm test` passes (SQL runs on an embedded Postgres; set `DATABASE_URL` for a real one).
- [ ] `npm run test:e2e` passes (`npx playwright install chromium`, or `CHROME_PATH=/usr/bin/google-chrome`).
- [ ] `npm start` answers `{"ok":true,"app":"lovescore"}` on `/api/health` and serves the app on `/`.
- [ ] Lighthouse (mobile, production build): Performance 99 · Accessibility 100 · Best Practices 100 · SEO 100.

## User guide

| Screen | What you do there |
|--------|-------------------|
| **Home** | Both totals, the lead, today/week/month/season toggle, one-tap presets. The *I did it / \<partner\> did it* switch decides who the points land on. |
| **Feed** | Every entry, filter by person, good/bad and status. Tap an entry to dispute, accept, forgive, edit or delete. |
| **Rewards** | Milestones with progress bars. Whoever hits *Claim* records it; un-claim is always possible. |
| **Recap** | Automatic weekly summary: top good deed, most improved, streaks, kindness ratio. Share it as text. |
| **Charts** | Points over time, kindness split, where the points come from. |
| **Settings** | Names, colour, avatar, presets and point values, rewards, language (EN / ES), theme, peace treaty, season reset, CSV/JSON export, demo data, history. |
| **History** | Every insert, edit, delete, dispute and treaty — visible to both partners. |

### How scoring works

- Points belong to **who did the deed**. Only entries with status `active` count.
- **Dispute** (with a comment) pauses the points until the affected partner **accepts** them back.
- **Forgive** voids a bad deed for good. Only negatives can be forgiven; only the affected partner can change a status; only the person who logged an entry can edit or delete it, and the sign of the points is fixed.
- Totals are always recomputed from the entries, so they are correct after every edit, dispute, forgiveness and deletion.

### Relationship-health guardrails

| Guardrail | Where it lives |
|-----------|----------------|
| Max 15 bad points per person per day | Enforced by the server (and the SQL triggers on Supabase); the UI disables presets that would exceed it |
| "Three bad deeds in a row — add a hug?" | Home screen nudge with a one-tap hug |
| **Peace treaty**: either partner can freeze scoring | Settings + Home banner, recorded in History |
| **Season reset** without deleting history | Settings |
| Both partners see everything; no hidden edits | Append-only audit log on every change |
| "For fun, not a substitute for talking" | First-run screens, Home footer and Settings |

## Backends

The UI talks to one `Repository` interface; three implementations sit behind it and pass the **same contract test**, so switching backend changes nothing else.

| Backend | When | How rooms are protected |
|---------|------|-------------------------|
| **Self-hosted server** (default when served by the server, or with `VITE_SERVER_URL`) | You want one command and no third party | Secret member tokens: creating or joining a room hands your phone a 256-bit token; only the two tokens can read or write the room. SQLite stores hashes, never tokens. |
| **Local demo** (no backend) | Trying it out, or static hosting | Per-device; each phone is its own room |
| **Supabase** (`VITE_SUPABASE_URL` + anon key) | Managed hosting, no server of your own | Accounts + Postgres row-level security. Realtime goes through a small `room_events` notification table, because Supabase does not apply RLS to DELETE events on published tables — only RLS-checked INSERT pings reach the two members. |

The app detects a same-origin server at startup (`/api/health`) and uses it automatically; that is why `npm start` needs no configuration.

### Server configuration

| Variable | Default | Notes |
|----------|---------|-------|
| `PORT` | `3000` | |
| `HOST` | `0.0.0.0` | |
| `DATA_DIR` | `./data` | SQLite database (WAL mode) and photos. **Back this up.** In Docker it is `/app/data`. |
| `DIST_DIR` | `./dist` | Web build to serve. Set to an empty string to run the API alone (e.g. app on GitHub Pages, `VITE_SERVER_URL` pointing here). |
| `ALLOWED_ORIGINS` | *(none)* | Comma-separated origins allowed to call the API cross-origin. Not needed when the app is served by the server itself. |

Client build variables: `VITE_SERVER_URL` (API base when hosted separately), `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (optional managed backend; anon key only — never commit `service_role`). Test-only: `DATABASE_URL`, `TEST_SUPABASE_*`, `TEST_{A,B,C}_{EMAIL,PASSWORD}`.

### Deploying

- **Image**: `docker run -d -p 3000:3000 -v lovescore-data:/app/data ghcr.io/toxykdude/lovescore:latest` (linux/amd64 + linux/arm64, built and smoke-tested on every push to `main`; also tagged `sha-<commit>` and `v<version>`).
- **Any Node host** (Render, Railway, Fly, a VPS, a Raspberry Pi): `npm ci && npm run build && npm start`, with a persistent disk on `DATA_DIR`. Put HTTPS in front (Caddy, Traefik, Cloudflare) — the installable PWA and service worker require a secure context; the app itself works over plain HTTP on your LAN.
- **Static hosts** (GitHub Pages, Vercel, Netlify): demo mode as is, or set `VITE_SERVER_URL` to your server for full sync. Hash routing means no rewrite rules are needed.

## Details

| Topic | Decision |
|-------|----------|
| **Server** | `server/`: Node's built-in `http` + `node:sqlite` + `ws`. No framework, no native modules, one runtime dependency. Rules live in `src/lib/rules.ts`, shared with the demo backend; the SQL triggers implement the same rules for Supabase. |
| **Realtime** | WebSocket per phone; any mutation pings both members, who reload the room. Works offline too: writes are queued on the phone and sent when the connection returns. |
| **Scoring logic** | Pure functions in `src/lib/scoring.ts` (totals, lead, streaks, kindness ratio, series, recap) — unit-tested and shared by every screen. |
| **Languages** | English and Spanish, typed dictionaries (`src/i18n/en.ts` is the source of truth; `es.ts` fails the build if a key is missing). New rooms get presets in the room's language. |
| **PWA** | `vite-plugin-pwa` precaches the app shell; manifest with icons, maskable icon and a *Log a hug* shortcut. Backend traffic is never cached. |
| **Accessibility** | WCAG AA: 44px targets, focus-visible rings, labelled controls, focus-trapped sheets, live regions for score changes, `prefers-reduced-motion` respected. Verified with axe on every screen in both languages. |
| **Photos** | Shrunk in the browser to a 1024px JPEG; stored under `DATA_DIR/photos/<room>/` (Supabase: private Storage bucket). |
| **Security** | Tokens hashed at rest, 10-second auth timeout on sockets, JSON body limit 64 KB / photos 2 MB, join attempts rate-limited per IP, path-traversal-safe static serving, CSP and security headers. |
| **Schema (Supabase)** | `supabase/migrations/0001…0004`. The audit log uses `record_id` + `table_name` so it can record changes to categories, rewards and the room too. |
| **Error contract** | Rules raise `CODE: message` (`DAILY_CAP`, `PEACE_TREATY`, `ONLY_TARGET`, `ONLY_LOGGER`, `ROOM_FULL`…) on every backend; the app maps codes to friendly, translated toasts. |

### Testing

| Suite | Command | Covers |
|-------|---------|--------|
| Unit | `npm run test:ui` | Scoring after edits/disputes/forgiveness/deletes, ranges, streaks, kindness ratio, charts, recap, i18n, CSV escaping, offline queue, error mapping, repository contract (local backend) |
| SQL | `npm run test:sql` | Migrations on real Postgres: RLS isolation, two-member lock, storage scope, dispute→accept→forgive permissions, daily cap, peace treaty, audit trail, Spanish seed |
| Server | `npm run test:server` | The full repository contract over HTTP, realtime delivery, photos, auth, rate limiting, static serving, CSP |
| Supabase (live) | `TEST_*` env vars, then `npx vitest run --project supabase` | The same repository contract against a real project (three fresh accounts) |
| E2E | `npm run test:e2e` | Demo flows in a real browser, **two browser contexts pairing by code and syncing live against the self-hosted server**, offline, language switch, axe (0 WCAG A/AA violations), service worker offline reload |

### Project layout

```
server/            self-hosted server: index.ts (HTTP + WS), store.ts (SQLite), http.ts, hub.ts, config.ts
src/
  lib/             types, scoring (pure), rules (shared guardrails), export, queue, theme, i18n/, repo/ (http + local + supabase)
  state/           RoomProvider (session, room, realtime, queue), ToastProvider
  components/      ui/, entries/, scoreboard/, charts/, layout/
  pages/           Home, Feed, Rewards, Recap, Stats, Settings, History, Auth (Supabase), Pair
supabase/          migrations 0001–0004 + Postgres tests
e2e/               Playwright + axe (demo and self-hosted targets)
```

## What is not verified here

- The Supabase backend has been verified against a live project: the repository contract, Realtime delivery between two members (inserts, updates and deletes; outsiders receive nothing) and the deployed site syncing two browser sessions. Email confirmation links were not exercised (test accounts were created directly in the database).
- Magic-link redirects assume the site root; set `emailRedirectTo` if you host under a sub-path.
- The weekly recap is computed on open (no push notifications).

## Next step

Ideas for v2: voice logging ("Alex made coffee"), couple challenges, AI-written weekly love notes, push when your partner logs something, rotating room tokens for lost phones, photo cleanup on delete, and a shared "date jar" that rewards can draw from.
