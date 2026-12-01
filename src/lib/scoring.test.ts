import { describe, expect, it } from 'vitest'
import {
  DAILY_NEG_CAP,
  awaitingMyResponse,
  categoryBreakdown,
  kindnessRatio,
  lead,
  needsBalanceNudge,
  negativeUsedToday,
  pointsSeries,
  rangeStart,
  splitLabel,
  statusLine,
  streak,
  totals,
  type CategoryStat,
} from './scoring'
import type { Category, Entry, Status } from './types'

const A = 'a', B = 'b'
const NOW = new Date('2026-03-10T20:00:00')
let seq = 0
const mk = (actor: string, points: number, status: Status = 'active', at = '2026-03-10T12:00:00', extra: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`,
  couple_id: 'c',
  actor_id: actor,
  target_id: actor === A ? B : A,
  logged_by: actor,
  category_id: null,
  category_label: null,
  points,
  note: null,
  photo_url: null,
  status,
  dispute_note: null,
  created_at: at,
  updated_at: at,
  ...extra,
})
const FROM = new Date('2026-01-01')

describe('totals', () => {
  it('sums active entries per actor', () => {
    expect(totals([mk(A, 5), mk(A, -3), mk(B, 4)], [A, B], FROM)).toEqual({ a: 2, b: 4 })
  })
  it('ignores disputed and forgiven entries', () => {
    expect(totals([mk(A, -3, 'forgiven'), mk(A, 5, 'disputed'), mk(A, 1)], [A, B], FROM).a).toBe(1)
  })
  it('never counts entries before the range start or season', () => {
    expect(totals([mk(A, 5, 'active', '2026-03-09T23:00:00')], [A, B], new Date('2026-03-10')).a).toBe(0)
  })
  it('is correct after an edit (points replaced, not added)', () => {
    const edited = { ...mk(A, -3), points: -5 }
    expect(totals([edited], [A, B], FROM).a).toBe(-5)
  })
  it('is correct after a deletion (entry simply gone)', () => {
    expect(totals(([] as Entry[]).filter((e) => e.id !== 'gone'), [A, B], FROM)).toEqual({ a: 0, b: 0 })
  })
  it('ignores unknown players', () => {
    expect(totals([mk('zzz', 9)], [A, B], FROM)).toEqual({ a: 0, b: 0 })
  })
})

describe('rangeStart', () => {
  it('today starts at midnight', () => {
    expect(rangeStart('today', '2020-01-01', NOW).getHours()).toBe(0)
  })
  it('week is the last 7 days, month the last 30', () => {
    expect(rangeStart('week', '2020-01-01', NOW).getDate()).toBe(4)
    expect(rangeStart('month', '2020-01-01', NOW).getDate()).toBe(9)
  })
  it('all-time starts at the season start', () => {
    expect(rangeStart('all', '2026-03-01', NOW).getTime()).toBe(new Date('2026-03-01').getTime())
  })
  it('never looks before the season', () => {
    expect(rangeStart('week', '2026-03-09', NOW).getTime()).toBe(new Date('2026-03-09').getTime())
  })
})

describe('statusLine', () => {
  const players = [{ id: A, display_name: 'Ana' }, { id: B, display_name: 'Ben' }]
  it('names the leader and margin', () => {
    expect(statusLine({ a: 12, b: 0 }, players)).toBe('Ana is winning by 12 💪')
    expect(statusLine({ a: 0, b: 12 }, players)).toBe('Ben is winning by 12 💪')
  })
  it('ties', () => {
    expect(statusLine({ a: 3, b: 3 }, players)).toBe("It's a tie 🤝")
  })
  it('escalates the bragging with the margin', () => {
    expect(statusLine({ a: 40, b: 3 }, players)).toBe('Ana is running away with it (+37) 🚀')
    expect(statusLine({ a: 5, b: 3 }, players)).toBe('Ana is just ahead by 2 🌸')
  })
  it('waits for a partner', () => {
    expect(statusLine({ a: 5 }, [players[0]!])).toBe('Invite your partner to start the game 💞')
    expect(lead({ a: 5 }).leaderId).toBeNull()
  })
})

describe('streak', () => {
  it('counts consecutive days of good deeds, with today as a free pass', () => {
    const e = [mk(A, 1, 'active', '2026-03-09T09:00:00'), mk(A, 2, 'active', '2026-03-08T09:00:00')]
    expect(streak(e, A, NOW)).toBe(2)
    expect(streak([...e, mk(A, 1, 'active', '2026-03-10T08:00:00')], A, NOW)).toBe(3)
  })
  it('breaks on a missed day, a bad day, or disputed deeds', () => {
    const e = [mk(A, 1, 'active', '2026-03-10T09:00:00'), mk(A, 1, 'active', '2026-03-08T09:00:00')]
    expect(streak(e, A, NOW)).toBe(1)
    expect(streak([mk(A, -1, 'active', '2026-03-10T09:00:00')], A, NOW)).toBe(0)
    expect(streak([mk(A, 1, 'disputed', '2026-03-10T09:00:00')], A, NOW)).toBe(0)
  })
  it('counts a deed yesterday as a live streak', () => {
    expect(streak([mk(A, 1, 'active', '2026-03-09T22:00:00')], A, NOW)).toBe(1)
  })
})

describe('kindnessRatio', () => {
  it('is good / (good + bad) as a percentage', () => {
    expect(kindnessRatio([mk(A, 3), mk(A, -1)], A)).toBe(75)
  })
  it('is null without data and ignores disputed entries', () => {
    expect(kindnessRatio([], A)).toBeNull()
    expect(kindnessRatio([mk(A, 5, 'disputed')], A)).toBeNull()
  })
  it('can be computed for the whole couple', () => {
    expect(kindnessRatio([mk(A, 5), mk(B, -5)])).toBe(50)
  })
})

describe('guardrail helpers', () => {
  it('negativeUsedToday mirrors the database cap (forgiven frees room, disputed counts)', () => {
    const e = [mk(A, -5, 'active', '2026-03-10T09:00:00'), mk(A, -4, 'disputed', '2026-03-10T10:00:00'), mk(A, -3, 'forgiven', '2026-03-10T11:00:00'), mk(A, -9, 'active', '2026-03-09T11:00:00'), mk(B, -9, 'active', '2026-03-10T11:00:00')]
    expect(negativeUsedToday(e, A, NOW)).toBe(9)
    expect(DAILY_NEG_CAP).toBe(15)
  })
  it('nudges after three bad deeds in a row', () => {
    const bad = [mk(A, -1, 'active', '2026-03-10T10:00:00'), mk(B, -1, 'active', '2026-03-10T11:00:00'), mk(A, -1, 'active', '2026-03-10T12:00:00')]
    expect(needsBalanceNudge(bad)).toBe(true)
    expect(needsBalanceNudge([...bad, mk(A, 5, 'active', '2026-03-10T13:00:00')])).toBe(false)
    expect(needsBalanceNudge(bad.slice(0, 2))).toBe(false)
  })
  it('lists negatives my partner logged about me', () => {
    const about = mk(A, -2, 'active', '2026-03-10T10:00:00', { target_id: B, logged_by: A })
    const mine = mk(A, -2, 'active', '2026-03-10T10:00:00', { target_id: B, logged_by: B })
    const good = mk(A, 2, 'active', '2026-03-10T10:00:00', { target_id: B })
    expect(awaitingMyResponse([about, mine, good], B, NOW).map((e) => e.id)).toEqual([about.id])
    // Older than a week: not nagged about anymore.
    const old = mk(A, -2, 'active', '2026-02-01T10:00:00', { target_id: B, logged_by: A })
    expect(awaitingMyResponse([about, old], B, NOW)).toHaveLength(1)
  })
})

describe('splitLabel', () => {
  it('separates emoji from name, tolerating plain text and multi-codepoint emoji', () => {
    expect(splitLabel('☕ Made coffee')).toEqual({ emoji: '☕', name: 'Made coffee' })
    expect(splitLabel('🗓️ Forgot our plan')).toEqual({ emoji: '🗓️', name: 'Forgot our plan' })
    expect(splitLabel('Just text')).toEqual({ emoji: '✨', name: 'Just text' })
    expect(splitLabel(null)).toEqual({ emoji: '✨', name: 'Custom' })
  })
})

describe('charts', () => {
  const cats: Category[] = [{ id: 'hug', couple_id: 'c', name: 'Hug', emoji: '🤗', default_points: 2, type: 'good', sort: 1 }]
  it('builds a running total per day', () => {
    const s = pointsSeries([mk(A, 5, 'active', '2026-03-09T10:00:00'), mk(B, 3, 'active', '2026-03-10T10:00:00')], [A, B], new Date('2026-03-08'), NOW)
    expect(s.map((p) => p.day)).toEqual(['2026-03-08', '2026-03-09', '2026-03-10'])
    expect(s.map((p) => [p.a, p.b])).toEqual([[0, 0], [5, 0], [5, 3]])
  })
  it('breaks points down by category, keeping labels of deleted categories', () => {
    const rows: Entry[] = [
      mk(A, 2, 'active', '2026-03-10', { category_id: 'hug', category_label: '🤗 Hug' }),
      mk(B, 4, 'active', '2026-03-10', { category_id: 'hug', category_label: '🤗 Hug' }),
      mk(A, -3, 'active', '2026-03-10', { category_id: null, category_label: '💢 Snapped' }),
      mk(A, 9, 'disputed', '2026-03-10', { category_id: 'hug' }),
    ]
    const stats: CategoryStat[] = categoryBreakdown(rows, cats, FROM)
    expect(stats).toEqual([
      { id: 'hug', label: 'Hug', emoji: '🤗', type: 'good', points: 6, count: 2, good: 6, bad: 0 },
      { id: null, label: 'Snapped', emoji: '💢', type: 'bad', points: -3, count: 1, good: 0, bad: 3 },
    ])
  })
})
