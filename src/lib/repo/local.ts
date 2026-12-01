// Demo-mode backend. Keeps the whole room in localStorage and syncs open tabs
// through a BroadcastChannel, so two tabs behave like two phones. It enforces
// the same rules as the SQL triggers so the demo feels like the real thing.
import { DEMO_IDS, DEMO_NOTE, buildDemoRoom, defaultPresets, defaultRewards } from '../demo'
import { newId } from '../id'
import { getLocale } from '../../i18n'
import { DAILY_NEG_CAP, MAX_NOTE, MAX_POINTS, negativeUsedToday } from '../scoring'
import { memoryStore, type KeyValueStore } from '../queue'
import type {
  AuditAction,
  AuditRow,
  AuthSession,
  Category,
  CategoryInput,
  Couple,
  Entry,
  EntryPatch,
  NewEntryInput,
  Player,
  ProfilePatch,
  Reward,
  RewardInput,
  Room,
  Status,
} from '../types'
import { fail, ok, type Repository, type Result } from './types'

const DATA_KEY = 'lovescore.local.v1'
const ME_KEY = 'lovescore.local.me'
const CHANNEL = 'lovescore.local'
const PHOTO_DB = 'lovescore.photos'
const PHOTO_STORE = 'blobs'
export const LOCAL_PHOTO_PREFIX = 'local:'

interface LocalData {
  version: 1
  couple: Couple
  players: Player[]
  categories: Category[]
  entries: Entry[]
  rewards: Reward[]
  audit: AuditRow[]
  auditSeq: number
}

export interface LocalOptions {
  store?: KeyValueStore
  sessionStore?: KeyValueStore
  /** Start with a lively demo room (default true). */
  seedDemo?: boolean
}

const guardError = (code: string, detail: string) => `${code}: ${detail}`

export class LocalRepository implements Repository {
  readonly mode = 'local' as const
  private readonly opts: LocalOptions
  private data: LocalData
  private raw: string | null = null
  private listeners = new Set<() => void>()
  private authListeners = new Set<(s: AuthSession | null) => void>()
  private queueListeners = new Set<() => void>()
  private channel: BroadcastChannel | null = null
  private objectUrls = new Map<string, string>()
  private memoryPhotos = new Map<string, Blob>()
  private db: IDBDatabase | null = null

  constructor(opts: LocalOptions = {}) {
    const store = opts.store ?? (typeof localStorage !== 'undefined' ? localStorage : memoryStore())
    this.opts = { ...opts, store, sessionStore: opts.sessionStore ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : memoryStore()) }
    this.raw = store.getItem(DATA_KEY)
    this.data = this.raw ? (JSON.parse(this.raw) as LocalData) : this.freshRoom()
    if (!this.raw) this.persist()
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL)
      this.channel.onmessage = () => this.listeners.forEach((l) => l())
    }
  }

  // ------------------------------------------------------------------ session
  get me(): string {
    const session = this.opts.sessionStore!
    const saved = session.getItem(ME_KEY)
    if (saved) return saved
    const first = this.data.players[0]!.id
    session.setItem(ME_KEY, first)
    return first
  }

  async getSession() {
    return { user: { id: this.me } }
  }
  onAuthStateChange(cb: (s: AuthSession | null) => void) {
    this.authListeners.add(cb)
    return () => this.authListeners.delete(cb)
  }
  async signIn(): Promise<Result<AuthSession>> {
    return ok({ user: { id: this.me } })
  }
  async signUp() {
    return ok({ needsConfirmation: false })
  }
  async sendMagicLink() {
    return ok(undefined)
  }
  async signOut() {
    this.authListeners.forEach((l) => l(null))
  }
  async switchUser(userId: string) {
    this.opts.sessionStore!.setItem(ME_KEY, userId)
    this.authListeners.forEach((l) => l({ user: { id: userId } }))
    this.listeners.forEach((l) => l())
  }

  // ------------------------------------------------------------------ pairing
  inviteUrl(code: string) {
    return `${typeof location !== 'undefined' ? location.origin + location.pathname : ''}#/join?code=${code}`
  }
  async loadRoom(): Promise<Room | null> {
    this.refresh()
    const { couple, players, categories, entries, rewards } = this.data
    if (!players.some((p) => p.id === this.me)) return null // not paired (like a missing profile row)
    return { couple, players, categories, entries: entries.slice().sort(byNewest), rewards: rewards.slice().sort((a, b) => a.threshold - b.threshold) }
  }
  private newPlayer(name: string): Player {
    const taken = new Set(this.data.players.map((p) => p.color))
    const color = ['#e0457b', '#2f80ed', '#22a06b', '#f2994a'].find((c) => !taken.has(c)) ?? '#7c5cff'
    return { id: this.me, couple_id: this.data.couple.id, display_name: name.trim().slice(0, 24), color, avatar: ['🦊', '🐼', '🐸', '🦉'][taken.size] ?? '🙂' }
  }
  async createRoom(displayName: string) {
    this.refresh()
    if (!displayName.trim()) return fail('INVALID_NAME: name cannot be empty')
    if (this.data.players.some((p) => p.id === this.me)) return fail('ALREADY_PAIRED: you already share a room')
    const now = new Date().toISOString()
    const couple: Couple = { id: newId(), created_at: now, season_start: now, invite_code: inviteCode(), frozen: false, frozen_by: null }
    const me = { ...this.newPlayer(displayName), couple_id: couple.id }
    const cid = couple.id
    this.data = {
      version: 1,
      couple,
      players: [me],
      categories: defaultPresets(getLocale()).map((c, i) => ({ ...c, id: newId(), couple_id: cid, sort: i })),
      rewards: defaultRewards(getLocale()).map((r, i) => ({ ...r, id: newId(), couple_id: cid, claimed_by: null, claimed_at: null, sort: i })),
      entries: [],
      audit: [],
      auditSeq: 0,
    }
    this.persist()
    this.listeners.forEach((l) => l())
    return ok(this.data.couple)
  }
  async joinRoom(code: string, displayName: string) {
    this.refresh()
    if (this.data.players.some((p) => p.id === this.me)) return fail('ALREADY_PAIRED: you already share a room')
    if (code.trim().toUpperCase() !== this.data.couple.invite_code) return fail('INVALID_CODE: no room with that code')
    if (this.data.players.length >= 2) return fail('ROOM_FULL: this room already has two people')
    this.mutate((d) => {
      const p = this.newPlayer(displayName)
      d.players.push(p)
      this.audit(d, 'users', p.id, 'insert', null, p)
    })
    return ok(this.data.couple)
  }

  subscribe(onChange: () => void) {
    this.listeners.add(onChange)
    return () => this.listeners.delete(onChange)
  }

  // ------------------------------------------------------------------ profile
  async updateProfile(patch: ProfilePatch) {
    this.refresh()
    const idx = this.data.players.findIndex((p) => p.id === this.me)
    if (idx < 0) return fail('NOT_PAIRED: no profile')
    const old = this.data.players[idx]!
    const next: Player = { ...old, display_name: patch.display_name.trim().slice(0, 24) || old.display_name, color: patch.color.toLowerCase(), avatar: patch.avatar.slice(0, 8) }
    this.mutate((d) => {
      d.players[idx] = next
      this.audit(d, 'users', old.id, 'update', old, next)
    })
    return ok(undefined)
  }

  // ------------------------------------------------------------------ entries
  async addEntry(input: NewEntryInput): Promise<Result<Entry>> {
    this.refresh()
    const d = this.data
    if (input.points === 0 || Math.abs(input.points) > MAX_POINTS) return fail('INVALID_POINTS: points must be between 1 and 50')
    if (d.couple.frozen) return fail(guardError('PEACE_TREATY', 'scoring is paused'))
    if (input.points < 0 && negativeUsedToday(d.entries, input.actor_id) - input.points > DAILY_NEG_CAP) {
      return fail(guardError('DAILY_CAP', 'too many bad points today'))
    }
    if (input.note && input.note.length > MAX_NOTE) return fail('INVALID_NOTE: note too long')
    const cat = d.categories.find((c) => c.id === input.category_id)
    const now = new Date().toISOString()
    const entry: Entry = {
      id: newId(),
      couple_id: d.couple.id,
      actor_id: input.actor_id,
      target_id: input.target_id,
      logged_by: this.me,
      category_id: input.category_id,
      category_label: input.category_label ?? (cat ? `${cat.emoji} ${cat.name}` : null),
      points: input.points,
      note: input.note ?? null,
      photo_url: null,
      status: 'active',
      dispute_note: null,
      created_at: input.created_at ?? now,
      updated_at: now,
    }
    this.mutate((x) => {
      x.entries.push(entry)
      this.audit(x, 'entries', entry.id, 'insert', null, entry)
    })
    return ok(entry)
  }

  queuedEntries() {
    return []
  }
  onQueueChange(cb: () => void) {
    this.queueListeners.add(cb)
    return () => this.queueListeners.delete(cb)
  }
  async retryQueue() {
    return []
  }
  cancelQueued() {}

  async updateEntry(id: string, patch: EntryPatch) {
    this.refresh()
    const idx = this.data.entries.findIndex((e) => e.id === id)
    if (idx < 0) return fail('NOT_FOUND: entry not found')
    const old = this.data.entries[idx]!
    if (old.logged_by !== this.me) return fail(guardError('ONLY_LOGGER', 'only the person who logged this can edit it'))
    const points = patch.points ?? old.points
    if (Math.sign(points) !== Math.sign(old.points)) return fail(guardError('SIGN_LOCKED', 'sign of points is fixed'))
    const next: Entry = { ...old, ...patch, points, updated_at: new Date().toISOString() }
    this.mutate((d) => {
      d.entries[idx] = next
      this.audit(d, 'entries', old.id, 'update', old, next)
    })
    return ok(next)
  }

  async setEntryStatus(id: string, status: Status, comment?: string) {
    this.refresh()
    const idx = this.data.entries.findIndex((e) => e.id === id)
    if (idx < 0) return fail('NOT_FOUND: entry not found')
    const old = this.data.entries[idx]!
    if (old.target_id !== this.me) return fail(guardError('ONLY_TARGET', 'only the affected partner can change the status'))
    if (status === 'forgiven' && old.points >= 0) return fail(guardError('FORGIVE_NEGATIVE_ONLY', 'only bad deeds can be forgiven'))
    if (status === 'disputed' && !(comment ?? '').trim()) return fail(guardError('DISPUTE_NEEDS_NOTE', 'say why'))
    const next: Entry = { ...old, status, dispute_note: status === 'disputed' ? comment!.trim().slice(0, MAX_NOTE) : null, updated_at: new Date().toISOString() }
    this.mutate((d) => {
      d.entries[idx] = next
      this.audit(d, 'entries', old.id, 'update', old, next)
    })
    return ok(next)
  }

  async deleteEntry(id: string) {
    this.refresh()
    const idx = this.data.entries.findIndex((e) => e.id === id)
    if (idx < 0) return fail('NOT_FOUND: entry not found')
    const old = this.data.entries[idx]!
    if (old.logged_by !== this.me) return fail(guardError('ONLY_LOGGER', 'only the person who logged this can delete it'))
    this.mutate((d) => {
      d.entries.splice(idx, 1)
      this.audit(d, 'entries', old.id, 'delete', old, null)
    })
    return ok(undefined)
  }

  // ------------------------------------------------------- categories & rewards
  async saveCategory(input: CategoryInput) {
    this.refresh()
    const d = this.data
    if (input.default_points === 0 || Math.abs(input.default_points) > MAX_POINTS) return fail('INVALID_POINTS: points must be between 1 and 50')
    const old = input.id ? d.categories.find((c) => c.id === input.id) : undefined
    const next: Category = {
      id: old?.id ?? newId(),
      couple_id: d.couple.id,
      name: input.name.trim().slice(0, 30) || 'Custom',
      emoji: input.emoji || '✨',
      default_points: input.default_points,
      type: input.default_points > 0 ? 'good' : 'bad',
      sort: input.sort,
    }
    this.mutate((x) => {
      if (old) x.categories[x.categories.findIndex((c) => c.id === old.id)] = next
      else x.categories.push(next)
      this.audit(x, 'categories', next.id, old ? 'update' : 'insert', old ?? null, next)
    })
    return ok(next)
  }
  async deleteCategory(id: string) {
    this.refresh()
    const idx = this.data.categories.findIndex((c) => c.id === id)
    if (idx < 0) return fail('NOT_FOUND: category not found')
    const old = this.data.categories[idx]!
    this.mutate((d) => {
      d.categories.splice(idx, 1)
      for (const e of d.entries) if (e.category_id === id) e.category_id = null // label snapshot stays
      this.audit(d, 'categories', old.id, 'delete', old, null)
    })
    return ok(undefined)
  }
  async saveReward(input: RewardInput) {
    this.refresh()
    const d = this.data
    if (input.threshold <= 0 || !input.title.trim()) return fail('INVALID_REWARD: threshold and title required')
    const old = input.id ? d.rewards.find((r) => r.id === input.id) : undefined
    const next: Reward = {
      id: old?.id ?? newId(),
      couple_id: d.couple.id,
      threshold: input.threshold,
      title: input.title.trim().slice(0, 80),
      emoji: input.emoji || '🎁',
      claimed_by: old?.claimed_by ?? null,
      claimed_at: old?.claimed_at ?? null,
      sort: input.sort,
    }
    this.mutate((x) => {
      if (old) x.rewards[x.rewards.findIndex((r) => r.id === old.id)] = next
      else x.rewards.push(next)
      this.audit(x, 'rewards', next.id, old ? 'update' : 'insert', old ?? null, next)
    })
    return ok(next)
  }
  async deleteReward(id: string) {
    this.refresh()
    const idx = this.data.rewards.findIndex((r) => r.id === id)
    if (idx < 0) return fail('NOT_FOUND: reward not found')
    const old = this.data.rewards[idx]!
    this.mutate((d) => {
      d.rewards.splice(idx, 1)
      this.audit(d, 'rewards', old.id, 'delete', old, null)
    })
    return ok(undefined)
  }
  private setClaim(id: string, claimed: boolean) {
    this.refresh()
    const idx = this.data.rewards.findIndex((r) => r.id === id)
    if (idx < 0) return fail('NOT_FOUND: reward not found')
    const old = this.data.rewards[idx]!
    const next: Reward = { ...old, claimed_by: claimed ? this.me : null, claimed_at: claimed ? new Date().toISOString() : null }
    this.mutate((d) => {
      d.rewards[idx] = next
      this.audit(d, 'rewards', old.id, 'update', old, next)
    })
    return ok(undefined)
  }
  async claimReward(id: string) {
    return this.setClaim(id, true)
  }
  async unclaimReward(id: string) {
    return this.setClaim(id, false)
  }

  // ------------------------------------------------------------------ health
  async setFrozen(frozen: boolean) {
    this.refresh()
    const old = this.data.couple
    const next: Couple = { ...old, frozen, frozen_by: frozen ? this.me : null }
    this.mutate((d) => {
      d.couple = next
      this.audit(d, 'couples', old.id, 'update', old, next)
    })
    return ok(undefined)
  }
  async resetSeason() {
    this.refresh()
    const old = this.data.couple
    const now = new Date().toISOString()
    const next: Couple = { ...old, season_start: now, frozen: false, frozen_by: null }
    this.mutate((d) => {
      d.couple = next
      d.rewards = d.rewards.map((r) => ({ ...r, claimed_by: null, claimed_at: null }))
      this.audit(d, 'couples', old.id, 'update', old, next)
    })
    return ok(undefined)
  }
  async loadAudit() {
    this.refresh()
    if (!this.data.players.some((p) => p.id === this.me)) return [] // outsiders see nothing (RLS)
    return this.data.audit.slice().sort((a, b) => b.id - a.id)
  }

  // ------------------------------------------------------------------ demo
  async loadDemo() {
    this.refresh()
    const d = this.data
    if (d.players.length < 2) return fail('NEEDS_PARTNER: invite your partner first')
    const demo = buildDemoRoom(new Date(), 20261201, getLocale())
    // Link demo entries to the room's own players and presets.
    const [first, second] = d.players as [Player, Player]
    const mapUser = (id: string) => (id === DEMO_IDS.alex ? first.id : second.id)
    const suffix = newId().slice(0, 4)
    const entries = demo.entries.map((e) => {
      const seed = demo.categories.find((c) => c.id === e.category_id) ?? null
      const cat = (seed && d.categories.find((c) => c.name === seed.name)) ?? (seed ? d.categories.find((c) => c.type === seed.type) ?? null : null)
      return { ...e, id: `${e.id}-${suffix}`, couple_id: d.couple.id, actor_id: mapUser(e.actor_id), target_id: mapUser(e.target_id), logged_by: mapUser(e.logged_by), category_id: cat?.id ?? null, category_label: cat ? `${cat.emoji} ${cat.name}` : e.category_label }
    })
    this.mutate((x) => {
      x.entries.push(...entries)
      this.audit(x, 'entries', null, 'insert', null, { demo: entries.length })
    })
    return ok(undefined)
  }
  async removeDemo() {
    this.refresh()
    const before = this.data.entries.length
    this.mutate((d) => {
      d.entries = d.entries.filter((e) => e.note !== DEMO_NOTE)
    })
    return ok(before - this.data.entries.length)
  }

  // ------------------------------------------------------------------ photos
  async uploadPhoto(entryId: string, blob: Blob): Promise<Result<string>> {
    const key = `${entryId}:${newId().slice(0, 8)}`
    await this.putPhoto(key, blob)
    return ok(`${LOCAL_PHOTO_PREFIX}${key}`)
  }
  async photoUrl(path: string | null): Promise<string | null> {
    if (!path) return null
    if (!path.startsWith(LOCAL_PHOTO_PREFIX)) return path
    const cached = this.objectUrls.get(path)
    if (cached) return cached
    const blob = await this.getPhoto(path.slice(LOCAL_PHOTO_PREFIX.length))
    if (!blob) return null
    const url = URL.createObjectURL(blob)
    this.objectUrls.set(path, url)
    return url
  }
  private openDb(): Promise<IDBDatabase | null> {
    if (this.db) return Promise.resolve(this.db)
    if (typeof indexedDB === 'undefined') return Promise.resolve(null)
    return new Promise((resolve) => {
      const req = indexedDB.open(PHOTO_DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(PHOTO_STORE)
      req.onsuccess = () => {
        this.db = req.result
        resolve(req.result)
      }
      req.onerror = () => resolve(null)
    })
  }
  private async putPhoto(key: string, blob: Blob) {
    const db = await this.openDb()
    if (!db) {
      this.memoryPhotos.set(key, blob)
      return
    }
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PHOTO_STORE, 'readwrite')
      tx.objectStore(PHOTO_STORE).put(blob, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  }
  private async getPhoto(key: string): Promise<Blob | null> {
    const db = await this.openDb()
    if (!db) return this.memoryPhotos.get(key) ?? null
    return new Promise((resolve) => {
      const req = db.transaction(PHOTO_STORE).objectStore(PHOTO_STORE).get(key)
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null)
      req.onerror = () => resolve(null)
    })
  }

  // ------------------------------------------------------------------ internals
  /** Re-read the shared store: another tab (acting as the partner) may have written. */
  private refresh() {
    const raw = this.opts.store!.getItem(DATA_KEY)
    if (raw && raw !== this.raw) {
      this.raw = raw
      this.data = JSON.parse(raw) as LocalData
    }
  }
  private freshRoom(): LocalData {
    const demo = buildDemoRoom()
    return { version: 1, couple: demo.couple, players: demo.players, categories: demo.categories, entries: demo.entries, rewards: demo.rewards, audit: [], auditSeq: 0 }
  }
  private mutate(fn: (d: LocalData) => void) {
    const draft: LocalData = JSON.parse(JSON.stringify(this.data))
    fn(draft)
    this.data = draft
    this.persist()
    this.listeners.forEach((l) => l())
    this.channel?.postMessage('change')
  }
  private audit(d: LocalData, table: string, recordId: string | null, action: AuditAction, old: unknown, next: unknown) {
    d.audit.push({ id: ++d.auditSeq, couple_id: d.couple.id, table_name: table, record_id: recordId, action, by_user: this.me, at: new Date().toISOString(), detail: { old, new: next } })
    if (d.audit.length > 500) d.audit.splice(0, d.audit.length - 500)
  }
  private persist() {
    this.raw = JSON.stringify(this.data)
    this.opts.store!.setItem(DATA_KEY, this.raw)
  }
}

function inviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
}

const byNewest = (a: Entry, b: Entry) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()

export { defaultPresets, defaultRewards }
