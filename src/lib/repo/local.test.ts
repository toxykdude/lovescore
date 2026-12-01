import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { memoryStore } from '../queue'
import { runRepoContract } from './contract'
import { LocalRepository } from './local'

runRepoContract(
  async () => {
    const store = memoryStore()
    const session = (id: string) => {
      const s = memoryStore()
      s.setItem('lovescore.local.me', id)
      return s
    }
    return {
      mode: 'local',
      a: new LocalRepository({ store, sessionStore: session('ua') }),
      b: new LocalRepository({ store, sessionStore: session('ub') }),
      c: new LocalRepository({ store, sessionStore: session('uc') }),
    }
  },
  { freshAccounts: true },
)

describe('LocalRepository demo mode', () => {
  it('seeds a lively room with a demo couple on first launch', async () => {
    const repo = new LocalRepository({ store: memoryStore(), sessionStore: memoryStore() })
    const room = await repo.loadRoom()
    expect(room?.players).toHaveLength(2)
    expect(room?.categories.length).toBeGreaterThanOrEqual(10)
    expect(room?.entries.length).toBeGreaterThan(40)
    expect(room?.entries.some((e) => e.status === 'disputed')).toBe(true)
    expect(room?.entries.some((e) => e.status === 'forgiven')).toBe(true)
  })

  it('switches perspective so one person can demo both sides', async () => {
    const store = memoryStore()
    const session = memoryStore()
    const repo = new LocalRepository({ store, sessionStore: session })
    const room = (await repo.loadRoom())!
    const other = room.players[1]!.id
    await repo.switchUser(other)
    expect((await repo.getSession())?.user.id).toBe(other)
  })

  it('keeps tabs in sync through the shared store', async () => {
    const store = memoryStore()
    const tab1 = new LocalRepository({ store, sessionStore: memoryStore() })
    const room = (await tab1.loadRoom())!
    const s2 = memoryStore()
    s2.setItem('lovescore.local.me', room.players[0]!.id)
    const tab2 = new LocalRepository({ store, sessionStore: s2 })
    await tab1.addEntry({ actor_id: room.players[0]!.id, target_id: room.players[1]!.id, category_id: room.categories[0]!.id, category_label: null, points: 1 })
    expect((await tab2.loadRoom())!.entries.length).toBe(room.entries.length + 1)
  })
})
