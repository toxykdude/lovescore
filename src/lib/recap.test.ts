import { describe, expect, it } from 'vitest'
import { recapText, weeklyRecap } from './scoring'
import { tm } from '../i18n'
import type { Entry, Player } from './types'

const A: Player = { id: 'a', couple_id: 'c', display_name: 'Ana', color: '#e0457b', avatar: '🦊' }
const B: Player = { id: 'b', couple_id: 'c', display_name: 'Ben', color: '#2f80ed', avatar: '🐼' }
// Wednesday 2026-03-11; the recap week is Mar 5–11, last week Feb 26–Mar 4.
const NOW = new Date('2026-03-11T20:00:00')
let seq = 0
const mk = (actor: string, points: number, at: string, label = '☕ Made coffee'): Entry => ({
  id: `r${++seq}`,
  couple_id: 'c',
  actor_id: actor,
  target_id: actor === 'a' ? 'b' : 'a',
  logged_by: actor,
  category_id: null,
  category_label: label,
  points,
  note: null,
  photo_url: null,
  status: 'active',
  dispute_note: null,
  created_at: at,
  updated_at: at,
})

describe('weeklyRecap', () => {
  it('picks the top good deed of the week', () => {
    const r = weeklyRecap([mk(A.id, 5, '2026-03-10T10:00:00'), mk(B.id, 7, '2026-03-07T10:00:00', '🎁 Gift')], [A, B], NOW)
    expect(r.topGoodDeed?.entry.category_label).toBe('🎁 Gift')
    expect(r.topGoodDeed?.player.id).toBe(B.id)
    expect(tm(r.headline)).toContain('Ben takes the week with “🎁 Gift” +7')
  })

  it('ignores last week when looking for the top deed', () => {
    const r = weeklyRecap([mk(A.id, 50, '2026-03-01T10:00:00')], [A, B], NOW)
    expect(r.topGoodDeed).toBeNull()
    expect(tm(r.headline)).toMatch(/quiet week/)
  })

  it('names the most improved partner by kindness ratio', () => {
    const entries = [
      // Last week Ana was 50% kind, Ben 100%.
      mk(A.id, 5, '2026-02-27T10:00:00'), mk(A.id, -5, '2026-02-28T10:00:00'), mk(B.id, 5, '2026-02-27T10:00:00'),
      // This week Ana is 100% kind, Ben dropped to 50%.
      mk(A.id, 5, '2026-03-09T10:00:00'), mk(B.id, 5, '2026-03-09T10:00:00'), mk(B.id, -5, '2026-03-10T10:00:00'),
    ]
    const r = weeklyRecap(entries, [A, B], NOW)
    expect(r.mostImproved?.player.id).toBe(A.id)
    expect(r.mostImproved).toMatchObject({ delta: 50, from: 50, to: 100 })
    expect(tm(r.headline)).toContain('Ana is most improved')
  })

  it('reports current streaks, kindness ratio and totals', () => {
    const entries = [mk(A.id, 2, '2026-03-11T09:00:00'), mk(A.id, 2, '2026-03-10T09:00:00'), mk(B.id, 4, '2026-03-10T09:00:00'), mk(B.id, -1, '2026-03-10T15:00:00')]
    const r = weeklyRecap(entries, [A, B], NOW)
    expect(r.streaks).toEqual({ a: 2, b: 1 }) // Ben was kind yesterday, so his streak is alive
    expect(r.kindness).toBe(89) // 8 good of 9 total
    expect(r.totals).toEqual({ a: 4, b: 3 })
    expect(r.goodCount).toBe(3)
    expect(r.badCount).toBe(1)
  })

  it('renders shareable text', () => {
    const r = weeklyRecap([mk(A.id, 5, '2026-03-10T10:00:00')], [A, B], NOW)
    const text = recapText(r, [A, B])
    expect(text).toContain('💌 LoveScore recap · Mar 5 – Mar 11')
    expect(text).toContain('🔥 Ana: 1-day streak, 5 pts this week')
    expect(text).toContain('Kindness ratio: 100%')
  })
})
