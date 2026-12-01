// Client for the self-hosted server (server/index.ts): JSON API + WebSocket.
// Rooms are protected by a secret member token kept on this device.
import { WriteQueue, isNetworkError, memoryStore, type KeyValueStore } from '../queue.ts'
import { getLocale } from '../../i18n/core.ts'
import { newId } from '../id.ts'
import type {
  AuditRow,
  AuthSession,
  Category,
  CategoryInput,
  Couple,
  Entry,
  EntryPatch,
  NewEntryInput,
  ProfilePatch,
  Reward,
  RewardInput,
  Room,
  Status,
} from '../types.ts'
import { fail, ok, type Repository, type Result } from './types.ts'

const SESSION_KEY = 'lovescore.http.session'
const QUEUE_KEY = 'lovescore.http.queue.v1'

interface StoredSession extends AuthSession {
  token: string
}

export interface QueuedEntry {
  id: string
  row: NewEntryInput & { id: string }
  entry: Entry
  queuedAt: string
}

type ApiError = { error: string }

export class HttpRepository implements Repository {
  readonly mode = 'http' as const
  private session: StoredSession | null
  private queue: WriteQueue<QueuedEntry>
  private listeners = new Set<() => void>()
  private authListeners = new Set<(s: AuthSession | null) => void>()
  private queueListeners = new Set<() => void>()
  private objectUrls = new Map<string, string>()

  constructor(
    /** API base URL. Empty string = same origin (the usual self-hosted setup). */
    private readonly baseUrl: string,
    private readonly store: KeyValueStore = typeof localStorage !== 'undefined' ? localStorage : memoryStore(),
  ) {
    this.queue = new WriteQueue(QUEUE_KEY, this.store)
    const raw = this.store.getItem(SESSION_KEY)
    this.session = raw ? (JSON.parse(raw) as StoredSession) : null
  }

  // ------------------------------------------------------------------ session
  async getSession(): Promise<StoredSession | null> {
    return this.session
  }
  onAuthStateChange(cb: (s: AuthSession | null) => void) {
    this.authListeners.add(cb)
    return () => this.authListeners.delete(cb)
  }
  private setSession(next: StoredSession | null) {
    this.session = next
    if (next) this.store.setItem(SESSION_KEY, JSON.stringify(next))
    else this.store.removeItem(SESSION_KEY)
    this.authListeners.forEach((l) => l(next))
  }
  async signIn(): Promise<Result<AuthSession>> {
    return fail('UNAUTHENTICATED: accounts are not used on this server')
  }
  async signUp(): Promise<Result<{ needsConfirmation: boolean }>> {
    return fail('UNAUTHENTICATED: accounts are not used on this server')
  }
  async sendMagicLink(): Promise<Result> {
    return fail('UNAUTHENTICATED: accounts are not used on this server')
  }
  /** Forgets this device's token. The room itself is untouched. */
  async signOut() {
    this.setSession(null)
  }

  // ------------------------------------------------------------------ pairing
  async loadRoom(): Promise<Room | null> {
    if (!this.session) return null
    const res = await this.request<Room>('GET', '/api/room')
    if (res.status === 401) {
      this.setSession(null)
      return null
    }
    return res.ok ? res.value : null
  }
  async createRoom(displayName: string): Promise<Result<Couple>> {
    const res = await this.request<{ token: string; playerId: string; room: Room }>('POST', '/api/rooms', { displayName, locale: getLocale() })
    if (!res.ok) return fail(res.error)
    this.setSession({ user: { id: res.value.playerId }, token: res.value.token })
    return ok(res.value.room.couple)
  }
  async joinRoom(code: string, displayName: string): Promise<Result<Couple>> {
    const res = await this.request<{ token: string; playerId: string; room: Room }>('POST', '/api/rooms/join', { code: code.trim().toUpperCase(), displayName })
    if (!res.ok) return fail(res.error)
    this.setSession({ user: { id: res.value.playerId }, token: res.value.token })
    return ok(res.value.room.couple)
  }

  subscribe(onChange: () => void): () => void {
    this.listeners.add(onChange)
    const socket = this.openSocket()
    return () => {
      this.listeners.delete(onChange)
      socket.close()
    }
  }

  // ------------------------------------------------------------------ profile
  async updateProfile(patch: ProfilePatch): Promise<Result> {
    return this.simple('PATCH', '/api/profile', patch)
  }

  // ------------------------------------------------------------------ entries
  async addEntry(input: NewEntryInput): Promise<Result<Entry>> {
    if (!this.session) return fail('UNAUTHENTICATED: join a room first')
    const id = newId()
    const now = new Date().toISOString()
    const row = { ...input, id, created_at: input.created_at ?? now }
    let res = await this.request<Entry>('POST', '/api/entries', row)
    if (!res.ok && isNetworkError(res.raw) && res.status === 0) {
      // Offline: keep it locally, show it immediately, send when back online.
      const entry: Entry = {
        id,
        couple_id: '',
        actor_id: input.actor_id,
        target_id: input.target_id,
        logged_by: this.session.user.id,
        category_id: input.category_id ?? null,
        category_label: input.category_label ?? null,
        points: input.points,
        note: input.note ?? null,
        photo_url: null,
        status: 'active',
        dispute_note: null,
        created_at: row.created_at,
        updated_at: now,
      }
      this.queue.push({ id, row, entry, queuedAt: now })
      this.queueListeners.forEach((l) => l())
      return ok(entry)
    }
    return res.ok ? ok(res.value) : fail(res.error)
  }

  queuedEntries(): Entry[] {
    return this.queue.list().map((q) => q.entry)
  }
  onQueueChange(cb: () => void) {
    this.queueListeners.add(cb)
    return () => this.queueListeners.delete(cb)
  }
  cancelQueued(id: string) {
    this.queue.remove(id)
    this.queueListeners.forEach((l) => l())
  }
  async retryQueue(): Promise<Array<{ id: string; error: string }>> {
    const refused: Array<{ id: string; error: string }> = []
    for (const item of this.queue.list()) {
      const res = await this.request<Entry>('POST', '/api/entries', item.row)
      if (!res.ok && res.status === 0) continue // still offline
      this.queue.remove(item.id)
      if (!res.ok) refused.push({ id: item.id, error: res.error })
    }
    this.queueListeners.forEach((l) => l())
    return refused
  }

  async updateEntry(id: string, patch: EntryPatch): Promise<Result<Entry>> {
    return this.request('PATCH', `/api/entries/${id}`, patch)
  }
  async setEntryStatus(id: string, status: Status, comment?: string): Promise<Result<Entry>> {
    return this.request('POST', `/api/entries/${id}/status`, { status, comment })
  }
  async deleteEntry(id: string): Promise<Result> {
    return this.simple('DELETE', `/api/entries/${id}`)
  }

  // ------------------------------------------------------- categories & rewards
  async saveCategory(input: CategoryInput): Promise<Result<Category>> {
    return this.request('POST', '/api/categories', input)
  }
  async deleteCategory(id: string): Promise<Result> {
    return this.simple('DELETE', `/api/categories/${id}`)
  }
  async saveReward(input: RewardInput): Promise<Result<Reward>> {
    return this.request('POST', '/api/rewards', input)
  }
  async deleteReward(id: string): Promise<Result> {
    return this.simple('DELETE', `/api/rewards/${id}`)
  }
  async claimReward(id: string): Promise<Result> {
    return this.simple('POST', `/api/rewards/${id}/claim`)
  }
  async unclaimReward(id: string): Promise<Result> {
    return this.simple('POST', `/api/rewards/${id}/unclaim`)
  }

  // ------------------------------------------------------------------ health
  async setFrozen(frozen: boolean): Promise<Result> {
    return this.simple('POST', '/api/couple/frozen', { frozen })
  }
  async resetSeason(): Promise<Result> {
    return this.simple('POST', '/api/couple/reset-season')
  }
  async loadAudit(): Promise<AuditRow[]> {
    if (!this.session) return []
    const res = await this.request<AuditRow[]>('GET', '/api/audit')
    return res.ok ? res.value : []
  }

  // ------------------------------------------------------------------ demo
  async loadDemo(): Promise<Result> {
    return this.simple('POST', '/api/demo', { locale: getLocale() })
  }
  async removeDemo(): Promise<Result<number>> {
    const res = await this.request<{ removed: number }>('DELETE', '/api/demo')
    return res.ok ? ok(res.value.removed ?? 0) : fail(res.error)
  }

  // ------------------------------------------------------------------ photos
  async uploadPhoto(entryId: string, blob: Blob): Promise<Result<string>> {
    const res = await this.request<{ path: string }>('POST', `/api/photos/${entryId}`, blob, 'image/jpeg')
    return res.ok ? ok(res.value.path) : fail(res.error)
  }
  async photoUrl(path: string | null): Promise<string | null> {
    if (!path) return null
    const cached = this.objectUrls.get(path)
    if (cached) return cached
    const entryId = path.startsWith('api:') ? path.slice(path.lastIndexOf('/') + 1).replace(/\.jpg$/, '') : null
    if (!entryId || !this.session) return null
    const res = await fetch(`${this.baseUrl}/api/photos/${entryId}`, { headers: this.authHeader() })
    if (!res.ok) return null
    const url = URL.createObjectURL(await res.blob())
    this.objectUrls.set(path, url)
    return url
  }

  // ------------------------------------------------------------------ internals
  private authHeader(): Record<string, string> {
    return this.session ? { Authorization: `Bearer ${this.session.token}` } : {}
  }
  private async simple(method: string, path: string, body?: unknown): Promise<Result> {
    const res = await this.request(method, path, body)
    return res.ok ? ok(undefined) : fail(res.error)
  }
  /** Fetch wrapper: always resolves (never throws), returns a Result plus the HTTP status. */
  private async request<T>(method: string, path: string, body?: unknown, contentType = 'application/json'): Promise<Result<T> & { status: number; raw?: unknown }> {
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: { ...this.authHeader(), ...(body === undefined ? {} : { 'Content-Type': contentType }) },
        body: body === undefined ? undefined : contentType === 'application/json' ? JSON.stringify(body) : (body as Blob),
      })
      const text = await res.text()
      let parsed: unknown = null
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {
        parsed = null
      }
      if (!res.ok) {
        const error = parsed && typeof parsed === 'object' && 'error' in parsed ? String((parsed as ApiError).error) : `${res.status}: request failed`
        return { ok: false, error, status: res.status }
      }
      return { ok: true, value: parsed as T, status: res.status }
    } catch (err) {
      return { ok: false, error: 'NETWORK: unreachable', status: 0, raw: err }
    }
  }
  /** WebSocket with auth-first protocol, heartbeat and reconnect with backoff. */
  private openSocket(): { close: () => void } {
    if (typeof WebSocket === 'undefined' || !this.session) return { close: () => {} }
    const wsBase = this.baseUrl ? this.baseUrl.replace(/^http/, 'ws') : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`
    let ws: WebSocket | null = null
    let attempts = 0
    let closed = false
    let ping: ReturnType<typeof setInterval> | undefined
    let reconnect: ReturnType<typeof setTimeout> | undefined
    const token = this.session.token
    const connect = () => {
      if (closed) return
      ws = new WebSocket(`${wsBase}/ws`)
      ws.onopen = () => {
        attempts = 0
        ws!.send(JSON.stringify({ type: 'auth', token }))
      }
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string }
          if (msg.type === 'change') this.listeners.forEach((l) => l())
        } catch {
          /* ignore malformed frames */
        }
      }
      ws.onclose = () => {
        clearInterval(ping)
        if (closed) return
        attempts++
        reconnect = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(attempts, 5)))
      }
      ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: 'ping' })), 25_000)
    }
    connect()
    return {
      close: () => {
        closed = true
        clearTimeout(reconnect)
        clearInterval(ping)
        ws?.close()
      },
    }
  }
}

