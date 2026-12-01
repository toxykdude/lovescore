# LoveScore 💞

A private, real-time scoreboard for two people who love each other. Log little kindnesses (and the occasional snappy moment), keep a running score, unlock rewards, and get a weekly recap — all on your phones, with the data locked to the two of you by Postgres row-level security.

Built with **React 19 + TypeScript + Vite + Tailwind v4 + Motion + Recharts**, backed by **Supabase** (Postgres, Auth, Realtime, Storage, RLS), shipped as an installable **PWA**. It also runs in a no-backend **demo mode** so you can try it right now.

## Quick path

1. **Try it in demo mode (no account, 2 minutes)**
   ```bash
   npm install
   npm run dev
   ```
   Open the printed URL. A demo couple (Alex 🦊 & Sam 🐼) is seeded with 30 days of history. Settings → *View as Sam* lets you play both sides; open a second tab and it syncs live.
2. **Connect Supabase (two real phones)**
   - Create a project at [supabase.com](https://supabase.com), then run the four files in `supabase/migrations/` in order in the SQL editor (or `supabase db push`).
   - Auth → Providers → Email: enable it. For quick testing turn off *Confirm email*.
   - `cp .env.example .env` and fill in your project's URL and **anon** key.
3. **Deploy**
   ```bash
   npm run build     # type-checks, then builds to dist/
   ```
   Push the repo to Vercel or Netlify (configs included), set the two env vars from `.env.example`, done. Both configs include the SPA rewrite.
   **GitHub Pages** is already wired: `.github/workflows/deploy-pages.yml` builds on every push to `main` and publishes to `https://<user>.github.io/<repo>/` (hash routing means no rewrite rules are needed). In the repo settings, Pages → Source must be *GitHub Actions*. Demo mode needs no secrets; to enable Supabase sync add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as repository secrets.

## Verify it works

```bash
npm test            # 90 tests: scoring, recap, i18n, export, offline queue, repository contract, SQL + RLS
npm run test:e2e    # 25 browser tests (Playwright + axe): flows, sync, offline, language, WCAG, PWA
```

- [ ] `npm test` passes. The SQL suite runs against an embedded Postgres (PGlite); set `DATABASE_URL` to run it against a real one.
- [ ] `npm run test:e2e` passes (needs `npx playwright install chromium`, or point `CHROME_PATH` at a system Chrome).
- [ ] Lighthouse (mobile, production build): Performance 99 · Accessibility 100 · Best Practices 100 · SEO 100.

## User guide

| Screen | What you do there |
|--------|-------------------|
| **Home** | Both totals, the lead, today/week/month/season toggle, one-tap presets (English or Spanish). The *I did it / \<partner\> did it* switch decides who the points land on. |
| **Feed** | Every entry, filter by person, good/bad and status. Tap an entry to dispute, accept, forgive, edit or delete. |
| **Rewards** | Milestones with progress bars. Whoever hits *Claim* records it; un-claim is always possible. |
| **Recap** | Automatic weekly summary: top good deed, most improved, streaks, kindness ratio. Share it as text. |
| **Charts** | Points over time, kindness split, where the points come from. |
| **Settings** | Names, colour, avatar, presets and point values, rewards, theme, peace treaty, season reset, CSV/JSON export, demo data, history. |
| **History** | Every insert, edit, delete, dispute and treaty — visible to both partners. |

### Pairing

Partner A signs up → *Create our room* → shares the 6-letter code (or link/QR). Partner B signs up → *Join with a code*. A third person is rejected: the database allows exactly two members.

### How scoring works

- Points belong to **who did the deed**. Only entries with status `active` count.
- **Dispute** (with a comment) pauses the points until the affected partner **accepts** them back.
- **Forgive** voids a bad deed for good. Only negatives can be forgiven; only the affected partner can change a status; only the person who logged an entry can edit or delete it, and the sign of the points is fixed.
- Totals are always recomputed from the entries, so they are correct after every edit, dispute, forgiveness and deletion.

### Relationship-health guardrails

| Guardrail | Where it lives |
|-----------|----------------|
| Max 15 bad points per person per day (UTC) | Database trigger + UI disables presets that would exceed it |
| "Three bad deeds in a row — add a hug?" | Home screen nudge with a one-tap hug |
| **Peace treaty**: either partner can freeze scoring | Settings + Home banner, recorded in History |
| **Season reset** without deleting history | Settings (RPC `reset_season`) |
| Both partners see everything; no hidden edits | Append-only `audit_log` written by triggers |
| "For fun, not a substitute for talking" | Sign-in, Home footer and Settings |

## Details

| Topic | Decision |
|-------|----------|
| **Backend choice** | Supabase: Postgres RLS gives the "only these two people" guarantee in the database, not the UI. Realtime `postgres_changes` keeps both phones live. |
| **Data access layer** | `src/lib/repo/types.ts` defines one `Repository` interface with two implementations: `SupabaseRepository` (real) and `LocalRepository` (demo: localStorage + BroadcastChannel, same rules). The UI never calls Supabase directly. |
| **Demo mode** | Used automatically when the env vars are missing, or from *Try the demo* on the sign-in screen. Everything stays on the device. |
| **Scoring logic** | Pure functions in `src/lib/scoring.ts` (totals, lead, streaks, kindness ratio, series, recap) — unit-tested and shared by every screen. |
| **Offline** | Writes that fail for network reasons are queued in `localStorage` and shown immediately with a *Syncing* badge, then flushed when the connection returns. The last room is cached so the scoreboard opens offline. |
| **PWA** | `vite-plugin-pwa` (Workbox) precaches the app shell; manifest with icons, maskable icon and a *Log a hug* shortcut. Backend traffic is never cached. |
| **Sub-path hosting** | `BASE_PATH=/repo/` (set by the Pages workflow) rebases every asset, manifest URL and the service-worker scope. Default is `/`. |
| **Languages** | English and Spanish, switchable in Settings and on the first-run screens; remembered per device and applied to dates, `<html lang>`, errors and newly created presets. `src/i18n/en.ts` is the typed source of truth — `es.ts` fails the build if a key is missing, and a new language is one more file in that shape. |
| **Accessibility** | WCAG AA: 44px targets, focus-visible rings, labelled controls, focus-trapped sheets, live regions for score changes, `prefers-reduced-motion` respected (no confetti/shake/animation). Verified with axe on every screen. |
| **Photos** | Shrunk in the browser to a 1024px JPEG, uploaded to a private Storage bucket scoped by the same couple check. |
| **Schema** | `supabase/migrations/0001…0004`. The audit log uses `record_id` + `table_name` (instead of `entry_id`) so it can record changes to categories, rewards and the room too. |
| **Error contract** | Triggers raise `CODE: message` (`DAILY_CAP`, `PEACE_TREATY`, `ONLY_TARGET`, `ONLY_LOGGER`, `ROOM_FULL`…); the app maps codes to friendly toasts. |

### Environment variables

| Variable | Required | Notes |
|----------|----------|-------|
| `VITE_SUPABASE_URL` | for real sync | Project URL. Without it the app runs in demo mode. |
| `VITE_SUPABASE_ANON_KEY` | for real sync | **Anon** key only — it is public by design and protected by RLS. Never commit the `service_role` key. |
| `DATABASE_URL` | optional | Run the SQL tests against a real Postgres instead of PGlite. |
| `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY`, `TEST_{A,B,C}_{EMAIL,PASSWORD}` | optional | Run the repository contract against a real project with three fresh accounts. |

### Testing

| Suite | Command | Covers |
|-------|---------|--------|
| Unit | `npm run test:ui` | Scoring after edits/disputes/forgiveness/deletes, ranges, streaks, kindness ratio, charts, recap, CSV escaping, offline queue, error mapping, repository contract (local backend) |
| SQL | `npm run test:sql` | Migrations on real Postgres: RLS isolation (outsider sees nothing), two-member lock, photo storage scope, dispute→accept→forgive permissions, logger-only edits/deletes, daily cap, peace treaty, audit trail, demo seed |
| E2E | `npm run test:e2e` | Real browser flows, two-tab sync, offline, cap, treaty, rewards, recap, charts, CSV download, axe (0 WCAG A/AA violations on 7 screens), keyboard logging, service worker offline reload |

### Project layout

```
src/
  lib/            types, scoring (pure), export, queue, theme, repo/ (local + supabase)
  state/          RoomProvider (session, room, realtime, queue), ToastProvider
  components/     ui/ (button, sheet, segmented…), entries/, scoreboard/, charts/, layout/
  pages/          Home, Feed, Rewards, Recap, Stats, Settings, History, Auth, Pair
supabase/
  migrations/     0001 schema+RLS · 0002 guardrails+RPCs · 0003 storage · 0004 realtime
  tests/          harness, Postgres bootstrap stub, rls.test.ts, guardrails.test.ts
e2e/              Playwright + axe
```

## What is stubbed or not verified here

- **Real Supabase run.** The Supabase backend is implemented and type-checked, and every rule it relies on is tested against real PostgreSQL 17 — but no live project was available in this environment, so sign-up email, magic links and Realtime over the network were not exercised end to end. The repository contract test (`src/lib/repo/supabase.test.ts`) runs the same checks against a real project when you provide the `TEST_*` variables.
- **Magic-link redirect** uses the site's root URL; if you host under a sub-path set `emailRedirectTo` accordingly.
- **Weekly recap** is computed on open (no push notification). See v2.

## Next step

Ideas for v2: voice logging ("Alex made coffee"), couple challenges ("three hugs before Friday"), AI-written weekly love notes, push when your partner logs something, photo cleanup when an entry is deleted, and a shared "date jar" that rewards can draw from.
