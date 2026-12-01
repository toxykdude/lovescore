// Deterministic demo data so the scoreboard looks alive on first load in demo
// mode. Same presets and rewards as seed_defaults() in the SQL migration.
import { DAILY_NEG_CAP, addDays, dayKey, negativeUsedToday, startOfDay } from './scoring.ts'
import { getLocale, type Locale } from '../i18n/core.ts'
import type { Category, Couple, Entry, Player, Reward } from './types.ts'

export type PresetSeed = Pick<Category, 'name' | 'emoji' | 'default_points' | 'type' | 'sort'>
export type RewardSeed = Pick<Reward, 'threshold' | 'title' | 'emoji' | 'sort'>

/** Presets a new room starts with, in the room's language (same list as public.seed_defaults() in SQL). */
const PRESETS: Record<Locale, PresetSeed[]> = {
  en: [
    { name: 'Hug', emoji: '🤗', default_points: 2, type: 'good', sort: 1 },
    { name: 'Made coffee', emoji: '☕', default_points: 5, type: 'good', sort: 2 },
    { name: 'Made dinner', emoji: '🍝', default_points: 5, type: 'good', sort: 3 },
    { name: 'Listened well', emoji: '👂', default_points: 3, type: 'good', sort: 4 },
    { name: 'Did the chores', emoji: '🧺', default_points: 4, type: 'good', sort: 5 },
    { name: 'Love note', emoji: '💌', default_points: 3, type: 'good', sort: 6 },
    { name: 'Surprise gift', emoji: '🎁', default_points: 7, type: 'good', sort: 7 },
    { name: 'Was late', emoji: '⏰', default_points: -2, type: 'bad', sort: 1 },
    { name: 'Ignored me', emoji: '📵', default_points: -3, type: 'bad', sort: 2 },
    { name: 'Snapped', emoji: '💢', default_points: -4, type: 'bad', sort: 3 },
    { name: 'Forgot our plan', emoji: '🗓️', default_points: -3, type: 'bad', sort: 4 },
    { name: 'Left a mess', emoji: '🧦', default_points: -2, type: 'bad', sort: 5 },
  ],
  es: [
    { name: 'Abrazo', emoji: '🤗', default_points: 2, type: 'good', sort: 1 },
    { name: 'Preparó café', emoji: '☕', default_points: 5, type: 'good', sort: 2 },
    { name: 'Preparó la cena', emoji: '🍝', default_points: 5, type: 'good', sort: 3 },
    { name: 'Escuchó de verdad', emoji: '👂', default_points: 3, type: 'good', sort: 4 },
    { name: 'Hizo las tareas', emoji: '🧺', default_points: 4, type: 'good', sort: 5 },
    { name: 'Nota de amor', emoji: '💌', default_points: 3, type: 'good', sort: 6 },
    { name: 'Regalo sorpresa', emoji: '🎁', default_points: 7, type: 'good', sort: 7 },
    { name: 'Llegó tarde', emoji: '⏰', default_points: -2, type: 'bad', sort: 1 },
    { name: 'Me ignoró', emoji: '📵', default_points: -3, type: 'bad', sort: 2 },
    { name: 'Contestó mal', emoji: '💢', default_points: -4, type: 'bad', sort: 3 },
    { name: 'Olvidó el plan', emoji: '🗓️', default_points: -3, type: 'bad', sort: 4 },
    { name: 'Dejó todo sucio', emoji: '🧦', default_points: -2, type: 'bad', sort: 5 },
  ],
}

const REWARDS: Record<Locale, RewardSeed[]> = {
  en: [
    { threshold: 100, title: 'Loser plans the next date night', emoji: '🍷', sort: 1 },
    { threshold: 250, title: 'Winner gets breakfast in bed', emoji: '🥞', sort: 2 },
    { threshold: 500, title: 'A whole lazy Sunday, no chores', emoji: '🛋️', sort: 3 },
  ],
  es: [
    { threshold: 100, title: 'Quien pierda planea la próxima cita', emoji: '🍷', sort: 1 },
    { threshold: 250, title: 'Desayuno a la cama para quien gane', emoji: '🥞', sort: 2 },
    { threshold: 500, title: 'Un domingo entero de sofá, sin tareas', emoji: '🛋️', sort: 3 },
  ],
}

export const defaultPresets = (locale: Locale = getLocale()): PresetSeed[] => PRESETS[locale] ?? PRESETS.en!
export const defaultRewards = (locale: Locale = getLocale()): RewardSeed[] => REWARDS[locale] ?? REWARDS.en!

export const DEMO_NOTE = '🌱 demo entry'
export const DEMO_IDS = {
  couple: '00000000-demo-0000-0000-00000000c0',
  alex: '00000000-demo-0000-0000-0000000000a1',
  sam: '00000000-demo-0000-0000-0000000000b2',
}

export interface DemoTarget {
  couple: Pick<Couple, 'id'>
  players: Pick<Player, 'id'>[]
  categories: Pick<Category, 'id' | 'name' | 'type' | 'emoji'>[]
}

/** Demo entries linked to a real room's players and presets (used by the local backend and the server). */
export function demoEntriesFor(room: DemoTarget, now = new Date(), locale: Locale = getLocale()): Entry[] {
  const demo = buildDemoRoom(now, 20261201, locale)
  const [first, second] = room.players as [Pick<Player, 'id'>, Pick<Player, 'id'>]
  const mapUser = (id: string) => (id === DEMO_IDS.alex ? first.id : second.id)
  return demo.entries.map((e) => {
    const seed = demo.categories.find((c) => c.id === e.category_id) ?? null
    const byName = seed ? room.categories.find((c) => c.name === seed.name) : undefined
    const byType = seed ? room.categories.find((c) => c.type === seed.type) : undefined
    const cat = byName ?? byType ?? null
    return {
      ...e,
      couple_id: room.couple.id,
      actor_id: mapUser(e.actor_id),
      target_id: mapUser(e.target_id),
      logged_by: mapUser(e.logged_by),
      category_id: cat?.id ?? null,
      category_label: cat ? `${cat.emoji} ${cat.name}` : e.category_label,
    }
  })
}

/** Small seeded PRNG (mulberry32) so the demo is lively but reproducible. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface DemoRoom {
  couple: Couple
  players: Player[]
  categories: Category[]
  rewards: Reward[]
  entries: Entry[]
}

export function buildDemoRoom(now = new Date(), seed = 20261201, locale: Locale = getLocale()): DemoRoom {
  const rand = rng(seed)
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)]!

  const couple: Couple = {
    id: DEMO_IDS.couple,
    created_at: addDays(now, -30).toISOString(),
    season_start: addDays(now, -30).toISOString(),
    invite_code: 'DEMO42',
    frozen: false,
    frozen_by: null,
  }
  const players: Player[] = [
    { id: DEMO_IDS.alex, couple_id: couple.id, display_name: 'Alex', color: '#e0457b', avatar: '🦊' },
    { id: DEMO_IDS.sam, couple_id: couple.id, display_name: 'Sam', color: '#2f80ed', avatar: '🐼' },
  ]
  const categories: Category[] = defaultPresets(locale).map((c, i) => ({
    ...c,
    id: `00000000-demo-cat-${String(i).padStart(2, '0')}`,
    couple_id: couple.id,
  }))
  const rewards: Reward[] = defaultRewards(locale).map((r, i) => ({
    ...r,
    id: `00000000-demo-rwd-${String(i).padStart(2, '0')}`,
    couple_id: couple.id,
    claimed_by: null,
    claimed_at: null,
  }))

  const entries: Entry[] = []
  let n = 0
  const push = (cat: Category, actor: Player, at: Date) => {
    const target = players.find((p) => p.id !== actor.id)!
    const id = `00000000-demo-ent-${String(++n).padStart(3, '0')}`
    entries.push({
      id,
      couple_id: couple.id,
      actor_id: actor.id,
      target_id: target.id,
      logged_by: rand() < 0.5 ? actor.id : target.id,
      category_id: cat.id,
      category_label: `${cat.emoji} ${cat.name}`,
      points: cat.default_points,
      note: DEMO_NOTE,
      photo_url: null,
      status: 'active',
      dispute_note: null,
      created_at: at.toISOString(),
      updated_at: at.toISOString(),
    })
  }

  // 30 days of history: 1–3 deeds a day, respecting the daily cap like the real app.
  for (let dayOffset = 30; dayOffset >= 1; dayOffset--) {
    const day = addDays(startOfDay(now), -dayOffset)
    const perDay = 1 + Math.floor(rand() * 3)
    for (let i = 0; i < perDay; i++) {
      const cat = pick(categories)
      const actor = pick(players)
      const at = new Date(day.getTime() + (7 + rand() * 14) * 3600_000)
      if (cat.default_points < 0 && negativeUsedToday(entries, actor.id, at) - cat.default_points > DAILY_NEG_CAP) continue
      push(cat, actor, at)
    }
  }
  // Today: only kind deeds so the live cap has room to breathe.
  const todayGood = categories.filter((c) => c.type === 'good')
  for (const hoursAgo of [5, 3, 1]) {
    push(pick(todayGood), pick(players), new Date(now.getTime() - hoursAgo * 3600_000))
  }

  // One dispute in progress and one forgiven deed, so the feed shows every state.
  const bad = entries.filter((e) => e.points < 0 && dayKey(new Date(e.created_at)) !== dayKey(now))
  const disputed = bad[bad.length - 1]
  const forgiven = bad[bad.length - 2]
  if (disputed) {
    disputed.status = 'disputed'
    disputed.dispute_note = locale === 'es' ? 'Estaba en una llamada de trabajo, lo prometo 📞' : 'I was stuck on a work call, promise 📞'
  }
  if (forgiven) {
    forgiven.status = 'forgiven'
    forgiven.dispute_note = null
  }

  return { couple, players, categories, rewards, entries }
}
