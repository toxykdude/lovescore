// A behaviour contract every Repository implementation must satisfy. It is the
// "dispute / forgive flow" and "totals are always correct" acceptance criteria,
// run once per backend (local demo in CI, Supabase when test credentials exist).
import { describe, expect, it } from 'vitest'
import { totals } from '../scoring'
import type { Entry, Status } from '../types'
import type { Repository } from './types'

export interface ContractFixture {
  mode: 'supabase' | 'http' | 'local'
  /** Three separate sessions: a couple (a, b) and an outsider (c). */
  a: Repository
  b: Repository
  c: Repository
}

const FROM = new Date('2000-01-01')
const sum = (entries: Entry[], id: string) => totals(entries, [id], FROM)[id] ?? 0
const roomOf = async (r: Repository) => {
  const room = await r.loadRoom()
  if (!room) throw new Error('fixture user is not paired')
  return room
}
const code = (s: string) => s.split(':')[0]

export function runRepoContract(fixture: () => Promise<ContractFixture>, opts: { freshAccounts: boolean }) {
  describe(`${opts.freshAccounts ? '' : '(re-runnable) '}repository contract`, () => {
    let f: ContractFixture
    let aId = ''
    let bId = ''
    let coupleId = ''

    it('pairs two people and locks the room', async () => {
      f = await fixture()
      let room = await f.a.loadRoom()
      if (!room) {
        const made = await f.a.createRoom('Alex')
        expect(made.ok, made.ok ? '' : made.error).toBe(true)
        room = await roomOf(f.a)
        expect(room.players).toHaveLength(1)
        expect(room.couple.invite_code).toMatch(/^[A-Z0-9]{6,8}$/)
      }
      coupleId = room.couple.id
      aId = room.players[0]!.id
      const joined = await f.b.joinRoom(room.couple.invite_code, 'Sam')
      expect(joined.ok, joined.ok ? '' : joined.error).toBe(true)
      const both = await roomOf(f.b)
      bId = both.players.find((p) => p.id !== aId)!.id
      // A third person can never get in.
      const third = await f.c.joinRoom(room.couple.invite_code, 'Intruder')
      expect(third.ok).toBe(false)
      expect(code(third.ok ? '' : third.error)).toMatch(/ROOM_FULL|ALREADY_PAIRED/)
      expect(await f.c.loadRoom()).toBeNull()
      expect(await f.c.loadAudit()).toEqual([])
    })

    let entryId = ''
    it('logs an entry that both partners can see, and the outsider cannot', async () => {
      const bad = await f.a.addEntry({ actor_id: aId, target_id: bId, category_id: null, category_label: '☕ Made coffee', points: -4 })
      expect(bad.ok, bad.ok ? '' : bad.error).toBe(true)
      if (!bad.ok) return
      entryId = bad.value.id
      expect(bad.value.logged_by).toBe(aId)
      expect(bad.value.status).toBe('active')
      const [a, b] = await Promise.all([roomOf(f.a), roomOf(f.b)])
      expect(sum(a.entries, aId)).toBe(-4)
      expect(sum(b.entries, aId)).toBe(-4)
    })

    const setStatus = async (r: Repository, status: Status, comment?: string) => {
      const res = await r.setEntryStatus(entryId, status, comment)
      return res.ok ? 'ok' : code(res.error)
    }

    it('runs dispute → accept → forgive with the right permissions', async () => {
      // Only the affected partner (B) may change the status, and a dispute needs a comment.
      expect(await setStatus(f.a, 'disputed', 'nope')).toBe('ONLY_TARGET')
      expect(await setStatus(f.b, 'disputed', '')).toBe('DISPUTE_NEEDS_NOTE')
      expect(await setStatus(f.b, 'disputed', 'I was on a call')).toBe('ok')
      expect(sum((await roomOf(f.a)).entries, aId)).toBe(0) // paused
      expect(await setStatus(f.b, 'active')).toBe('ok')
      let entry = (await roomOf(f.a)).entries.find((e) => e.id === entryId)!
      expect(entry.status).toBe('active')
      expect(entry.dispute_note).toBeNull()
      expect(sum((await roomOf(f.a)).entries, aId)).toBe(-4)
      expect(await setStatus(f.b, 'forgiven')).toBe('ok')
      entry = (await roomOf(f.a)).entries.find((e) => e.id === entryId)!
      expect(entry.status).toBe('forgiven')
      expect(sum((await roomOf(f.a)).entries, aId)).toBe(0) // voided
    })

    it('lets only the logger edit, never flip the sign, and only the logger delete', async () => {
      const foreign = await f.b.updateEntry(entryId, { points: -1 })
      expect(code(foreign.ok ? '' : foreign.error)).toBe('ONLY_LOGGER')
      const flipped = await f.a.updateEntry(entryId, { points: 4 })
      expect(code(flipped.ok ? '' : flipped.error)).toBe('SIGN_LOCKED')
      const edited = await f.a.updateEntry(entryId, { points: -2, note: 'it was minor' })
      expect(edited.ok, edited.ok ? '' : edited.error).toBe(true)
      expect(sum((await roomOf(f.b)).entries, aId)).toBe(0) // still forgiven
      // The affected partner accepts it back so the edit shows in the totals, then the logger deletes it.
      expect(await setStatus(f.b, 'active')).toBe('ok')
      expect(sum((await roomOf(f.b)).entries, aId)).toBe(-2)
      const notMine = await f.b.deleteEntry(entryId)
      expect(code(notMine.ok ? '' : notMine.error)).toMatch(/ONLY_LOGGER/)
      const mine = await f.a.deleteEntry(entryId)
      expect(mine.ok, mine.ok ? '' : mine.error).toBe(true)
      expect(sum((await roomOf(f.b)).entries, aId)).toBe(0)
    })

    it('caps bad points per person per day', async () => {
      const ids: string[] = []
      for (const p of [-5, -5, -5]) {
        const r = await f.a.addEntry({ actor_id: aId, target_id: bId, category_id: null, category_label: null, points: p })
        if (!r.ok) {
          // An account that already logged bad deeds today hits the cap early: fine, that is the rule.
          expect(code(r.error)).toBe('DAILY_CAP')
          return
        }
        ids.push(r.value.id)
      }
      const over = await f.a.addEntry({ actor_id: aId, target_id: bId, category_id: null, category_label: null, points: -1 })
      expect(code(over.ok ? '' : over.error)).toBe('DAILY_CAP')
      // The other person has their own budget, and good deeds are never capped.
      expect((await f.b.addEntry({ actor_id: bId, target_id: aId, category_id: null, category_label: null, points: -5 })).ok).toBe(true)
      expect((await f.a.addEntry({ actor_id: aId, target_id: bId, category_id: null, category_label: null, points: 50 })).ok).toBe(true)
    })

    it('lets either partner call a peace treaty that freezes new entries', async () => {
      expect((await f.b.setFrozen(true)).ok).toBe(true)
      const frozen = await f.a.addEntry({ actor_id: aId, target_id: bId, category_id: null, category_label: null, points: 5 })
      expect(code(frozen.ok ? '' : frozen.error)).toBe('PEACE_TREATY')
      expect((await roomOf(f.a)).couple.frozen).toBe(true)
      expect((await f.a.setFrozen(false)).ok).toBe(true)
      expect((await f.a.addEntry({ actor_id: aId, target_id: bId, category_id: null, category_label: null, points: 5 })).ok).toBe(true)
    })

    it('shares categories and rewards between partners', async () => {
      const saved = await f.a.saveCategory({ name: 'Foot rub', emoji: '🦶', default_points: 6, type: 'good', sort: 99 })
      expect(saved.ok, saved.ok ? '' : saved.error).toBe(true)
      if (!saved.ok) return
      expect(saved.value.type).toBe('good')
      expect((await roomOf(f.b)).categories.some((c) => c.id === saved.value.id)).toBe(true)
      const reward = await f.b.saveReward({ threshold: 10, title: 'Movie pick', emoji: '🎬', sort: 99 })
      expect(reward.ok, reward.ok ? '' : reward.error).toBe(true)
      if (reward.ok) {
        expect((await f.b.claimReward(reward.value.id)).ok).toBe(true)
        expect((await roomOf(f.a)).rewards.find((r) => r.id === reward.value.id)?.claimed_by).toBe(bId)
        expect((await f.a.unclaimReward(reward.value.id)).ok).toBe(true)
      }
      expect((await f.a.deleteCategory(saved.value.id)).ok).toBe(true)
      expect((await roomOf(f.b)).categories.some((c) => c.id === saved.value.id)).toBe(false)
    })

    it('resets the season without touching history', async () => {
      const before = await roomOf(f.a)
      expect((await f.a.resetSeason()).ok).toBe(true)
      const after = await roomOf(f.a)
      expect(new Date(after.couple.season_start).getTime()).toBeGreaterThanOrEqual(new Date(before.couple.season_start).getTime())
      expect(after.entries.length).toBe(before.entries.length)
      expect(after.rewards.every((r) => r.claimed_by === null)).toBe(true)
    })

    it('records an audit trail both partners can read and nobody can write', async () => {
      const log = await f.b.loadAudit()
      expect(log.length).toBeGreaterThan(5)
      expect(log.some((r) => r.table_name === 'entries' && r.action === 'delete')).toBe(true)
      expect(log.some((r) => r.table_name === 'entries' && r.action === 'update')).toBe(true)
      expect(log.every((r) => r.couple_id === coupleId)).toBe(true)
      expect(await f.c.loadAudit()).toEqual([])
    })

    it('loads and removes demo data', async () => {
      const before = (await roomOf(f.a)).entries.length
      const demo = await f.a.loadDemo()
      expect(demo.ok, demo.ok ? '' : demo.error).toBe(true)
      if (!demo.ok) return
      expect((await roomOf(f.b)).entries.length).toBeGreaterThan(before)
      const removed = await f.b.removeDemo()
      expect(removed.ok, removed.ok ? '' : removed.error).toBe(true)
      expect((await roomOf(f.a)).entries.length).toBe(before)
    })

    it('updates the profile', async () => {
      expect((await f.a.updateProfile({ display_name: 'Alexandra', color: '#ABCDEF', avatar: '🦊' })).ok).toBe(true)
      const me = (await roomOf(f.b)).players.find((p) => p.id === aId)!
      expect(me.display_name).toBe('Alexandra')
      expect(me.color.toLowerCase()).toBe('#abcdef')
    })
  })
}
