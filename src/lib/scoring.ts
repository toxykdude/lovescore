// Pure scoring logic. Points belong to the ACTOR (the person who did the deed).
// Only 'active' entries count: disputed entries pause, forgiven entries void.
// Everything here is a plain function of (entries, players, now) so totals are
// always derivable — after edits, disputes, forgiveness or deletions alike.
import type { Category, Entry, Player, Range } from './types.ts'
import { getLocale, t, tm, type Message } from '../i18n/core.ts'

/** Daily limit of bad points per person. Mirrors public.daily_neg_cap() in SQL. */
export const DAILY_NEG_CAP = 15
export const MAX_POINTS = 50
export const MAX_NOTE = 280

export const counts = (e: Entry) => e.status === 'active'
export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

// ---------------------------------------------------------------------------
// Dates (local time; the UI is a phone app, days are the user's days)
// ---------------------------------------------------------------------------
export const startOfDay = (d: Date) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
export const addDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
export const dayKey = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export const sameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b)
export const inRange = (e: Entry, from: Date, to?: Date) => {
  const t = new Date(e.created_at).getTime()
  return t >= from.getTime() && (to === undefined || t <= to.getTime())
}

/** First instant a range covers, never earlier than the season start. */
export function rangeStart(range: Range, seasonStart: string, now = new Date()): Date {
  const season = new Date(seasonStart)
  let d = startOfDay(now)
  if (range === 'week') d = addDays(d, -6)
  else if (range === 'month') d = addDays(d, -29)
  else if (range === 'all') return season
  return d > season ? d : season
}

// ---------------------------------------------------------------------------
// Totals, lead, streaks
// ---------------------------------------------------------------------------
export function totals(entries: Entry[], playerIds: string[], from: Date): Record<string, number> {
  const t: Record<string, number> = Object.fromEntries(playerIds.map((id) => [id, 0]))
  for (const e of entries) if (counts(e) && e.actor_id in t && inRange(e, from)) t[e.actor_id] = (t[e.actor_id] ?? 0) + e.points
  return t
}

export function lead(totals: Record<string, number>): { leaderId: string | null; margin: number } {
  const ids = Object.keys(totals)
  if (ids.length < 2) return { leaderId: null, margin: 0 }
  const [a, b] = ids as [string, string]
  const margin = Math.abs(totals[a]! - totals[b]!)
  return { leaderId: margin === 0 ? null : totals[a]! > totals[b]! ? a : b, margin }
}

export type { Message }

/** A playful one-liner: "Alex is winning by 12 💪". */
export function statusLine(totals: Record<string, number>, players: Pick<Player, 'id' | 'display_name'>[]): string {
  if (players.length < 2) return t('status.waiting')
  const { leaderId, margin } = lead(totals)
  if (!leaderId) return t('status.tie')
  const name = players.find((p) => p.id === leaderId)?.display_name ?? 'Someone'
  if (margin >= 25) return t('status.running', { name, margin })
  if (margin >= 10) return t('status.winning', { name, margin })
  return t('status.ahead', { name, margin })
}

/** Consecutive days (ending today or yesterday) with at least one good deed. */
export function streak(entries: Entry[], playerId: string, now = new Date()): number {
  const days = new Set(
    entries.filter((e) => counts(e) && e.actor_id === playerId && e.points > 0).map((e) => dayKey(new Date(e.created_at))),
  )
  let d = startOfDay(now)
  let n = 0
  if (!days.has(dayKey(d))) d = addDays(d, -1) // today is a free pass: a streak lives until midnight
  while (days.has(dayKey(d))) {
    n++
    d = addDays(d, -1)
  }
  return n
}

/** Share of points that were kind this period: good / (good + |bad|), as a percentage. */
export function kindnessRatio(entries: Entry[], playerId?: string, from?: Date): number | null {
  let good = 0
  let bad = 0
  for (const e of entries) {
    if (!counts(e) || (playerId && e.actor_id !== playerId) || (from && !inRange(e, from))) continue
    if (e.points > 0) good += e.points
    else bad -= e.points
  }
  return good + bad === 0 ? null : Math.round((100 * good) / (good + bad))
}

export function kindnessLabel(ratio: number | null): string {
  if (ratio === null) return t('kindness.none')
  if (ratio >= 85) return t('kindness.high')
  if (ratio >= 65) return t('kindness.sweet')
  if (ratio >= 45) return t('kindness.balance')
  return t('kindness.grow')
}

/** Bad points already used today by a player. Mirrors the database cap rule:
 *  active and disputed negatives count, forgiven ones do not. */
export function negativeUsedToday(entries: Pick<Entry, 'actor_id' | 'points' | 'status' | 'created_at'>[], playerId: string, now = new Date()): number {
  let used = 0
  for (const e of entries) {
    if (e.actor_id === playerId && e.points < 0 && e.status !== 'forgiven' && sameDay(new Date(e.created_at), now)) used -= e.points
  }
  return used
}

/** True when the three most recent entries are all bad. Time for a hug. */
export function needsBalanceNudge(entries: Entry[]): boolean {
  const recent = entries.filter(counts).sort(byNewest).slice(0, 3)
  return recent.length === 3 && recent.every((e) => e.points < 0)
}

/** Recent negative entries the partner logged about me that still count (last 7 days). */
export function awaitingMyResponse(entries: Entry[], meId: string, now = new Date()): Entry[] {
  const since = addDays(startOfDay(now), -7).getTime()
  return entries
    .filter((e) => e.status === 'active' && e.target_id === meId && e.logged_by !== meId && e.points < 0 && new Date(e.created_at).getTime() >= since)
    .sort(byNewest)
}

export const byNewest = (a: Entry, b: Entry) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------
export interface SeriesPoint {
  day: string
  label: string
  [playerId: string]: number | string
}

/** Running total per day for each player, starting from zero at `from`. */
export function pointsSeries(entries: Entry[], playerIds: string[], from: Date, to = new Date()): SeriesPoint[] {
  const running: Record<string, number> = Object.fromEntries(playerIds.map((id) => [id, 0]))
  const byDay = new Map<string, Entry[]>()
  for (const e of entries) {
    if (!counts(e) || !inRange(e, from, to)) continue
    const key = dayKey(new Date(e.created_at))
    byDay.set(key, [...(byDay.get(key) ?? []), e])
  }
  const out: SeriesPoint[] = []
  for (let d = startOfDay(from); d <= to; d = addDays(d, 1)) {
    for (const e of byDay.get(dayKey(d)) ?? []) running[e.actor_id] = (running[e.actor_id] ?? 0) + e.points
    out.push({ day: dayKey(d), label: shortDate(d), ...running })
  }
  return out
}

export interface CategoryStat {
  id: string | null
  label: string
  emoji: string
  type: 'good' | 'bad'
  points: number
  count: number
  good: number
  bad: number
}

/** Splits a category snapshot like "☕ Made coffee" into its emoji and name. */
export function splitLabel(label: string | null): { emoji: string; name: string } {
  if (!label) return { emoji: '✨', name: 'Custom' }
  const m = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s+(.+)$/u.exec(label)
  return m ? { emoji: m[1]!, name: m[2]! } : { emoji: '✨', name: label }
}

/** Points and counts per category for a period (deleted categories keep their snapshot label). */
export function categoryBreakdown(entries: Entry[], categories: Category[], from: Date): CategoryStat[] {
  const map = new Map<string, CategoryStat>()
  for (const e of entries) {
    if (!counts(e) || !inRange(e, from)) continue
    const key = e.category_id ?? `custom:${e.category_label ?? ''}`
    const cat = categories.find((c) => c.id === e.category_id)
    const snapshot = splitLabel(e.category_label)
    const stat = map.get(key) ?? {
      id: e.category_id,
      label: cat?.name ?? snapshot.name,
      emoji: cat?.emoji ?? snapshot.emoji,
      type: cat?.type ?? (e.points > 0 ? 'good' : 'bad'),
      points: 0,
      count: 0,
      good: 0,
      bad: 0,
    }
    stat.points += e.points
    stat.count++
    if (e.points > 0) stat.good += e.points
    else stat.bad -= e.points
    map.set(key, stat)
  }
  return [...map.values()].sort((a, b) => b.points - a.points)
}

export function shortDate(d: Date): string {
  return d.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })
}

// ---------------------------------------------------------------------------
// Weekly recap
// ---------------------------------------------------------------------------
export interface WeeklyRecap {
  weekStart: Date
  weekEnd: Date
  prevStart: Date
  topGoodDeed: { entry: Entry; player: Player } | null
  mostImproved: { player: Player; delta: number; from: number | null; to: number | null } | null
  streaks: Record<string, number>
  kindness: number | null
  totals: Record<string, number>
  goodCount: number
  badCount: number
  /** Message descriptor, so the recap can be memoised across language changes. */
  headline: Message
}

/** Auto-summary of the last 7 days: top good deed, most improved, streaks, kindness ratio. */
export function weeklyRecap(entries: Entry[], players: Player[], now = new Date()): WeeklyRecap {
  const weekEnd = now
  const weekStart = addDays(startOfDay(now), -6)
  const prevStart = addDays(weekStart, -7)
  const prevEnd = addDays(weekStart, -1)
  const thisWeek = entries.filter((e) => counts(e) && inRange(e, weekStart, weekEnd))
  const lastWeek = entries.filter((e) => counts(e) && inRange(e, prevStart, prevEnd))

  const good = thisWeek.filter((e) => e.points > 0).sort((a, b) => b.points - a.points || byNewest(a, b))
  const top = good[0]
  const topGoodDeed = top ? { entry: top, player: players.find((p) => p.id === top.actor_id)! } : null

  let mostImproved: WeeklyRecap['mostImproved'] = null
  for (const p of players) {
    if (!thisWeek.some((e) => e.actor_id === p.id)) continue
    const to = kindnessRatio(thisWeek, p.id)
    const from = kindnessRatio(lastWeek, p.id)
    const delta = (to ?? 50) - (from ?? 50)
    if (delta > 0 && (!mostImproved || delta > mostImproved.delta)) mostImproved = { player: p, delta, from, to }
  }

  const streaks = Object.fromEntries(players.map((p) => [p.id, streak(entries, p.id, now)]))
  const t = totals(thisWeek, players.map((p) => p.id), weekStart)
  const kindness = kindnessRatio(thisWeek)
  const goodCount = thisWeek.filter((e) => e.points > 0).length
  const badCount = thisWeek.length - goodCount

  const headline = recapHeadline({ players, topGoodDeed, mostImproved, goodCount, totals: t })
  return { weekStart, weekEnd, prevStart, topGoodDeed, mostImproved, streaks, kindness, totals: t, goodCount, badCount, headline }
}

function recapHeadline(x: {
  players: Player[]
  topGoodDeed: WeeklyRecap['topGoodDeed']
  mostImproved: WeeklyRecap['mostImproved']
  goodCount: number
  totals: Record<string, number>
}): Message {
  if (!x.topGoodDeed) return { key: 'recap.headline.none' }
  const deed = x.topGoodDeed.entry.category_label ?? 'a kind deed'
  const base = { name: x.topGoodDeed.player.display_name, deed, points: signed(x.topGoodDeed.entry.points) }
  if (x.mostImproved) return { key: 'recap.headline.improved', params: { ...base, other: x.mostImproved.player.display_name } }
  if (x.players.length === 2 && x.goodCount > 0) {
    const { leaderId, margin } = lead(x.totals)
    if (!leaderId && margin === 0) return { key: 'recap.headline.matched', params: base }
  }
  return { key: 'recap.headline.top', params: base }
}

/** Recap as plain text, for sharing (built at share time in the active language). */
export function recapText(r: WeeklyRecap, players: Player[]): string {
  const names = Object.fromEntries(players.map((p) => [p.id, p.display_name]))
  const lines = [
    t('recap.shareHeader', { range: `${shortDate(r.weekStart)} – ${shortDate(r.weekEnd)}` }),
    tm(r.headline),
  ]
  if (r.topGoodDeed) {
    lines.push(t('recap.shareTop', { deed: r.topGoodDeed.entry.category_label ?? 'kind deed', points: signed(r.topGoodDeed.entry.points), name: r.topGoodDeed.player.display_name }))
  }
  if (r.mostImproved) lines.push(t('recap.shareImproved', { name: r.mostImproved.player.display_name, delta: r.mostImproved.delta }))
  lines.push(...players.map((p) => t('recap.sharePlayer', { name: names[p.id] ?? '', streak: r.streaks[p.id] ?? 0, points: r.totals[p.id] ?? 0 })))
  lines.push(r.kindness === null ? t('recap.shareKindnessNone') : t('recap.shareKindness', { ratio: r.kindness }))
  return lines.join('\n')
}
