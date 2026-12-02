// Supabase backend: Postgres + Auth + Realtime + Storage, secured by RLS.
// Every rule (daily cap, peace treaty, who may edit what) lives in the database
// (see supabase/migrations); this class only maps calls and error codes.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { isNetworkError, WriteQueue, memoryStore, type KeyValueStore } from '../queue'
import type {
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
import { errorCode, friendlyMessage } from './errors'

// Data errors keep their raw `CODE: detail` text (like the other backends);
// the UI translates them. Only auth errors are made human here, because the
// sign-in screen shows them directly.
import { fail, ok, type Repository, type Result } from './types'
import { newId } from '../id'
import { getLocale } from '../../i18n/core'

const QUEUE_KEY = 'lovescore.queue.v1'
const BUCKET = 'photos'
/** Queued write: the row plus everything needed to display it before it lands. */
export interface QueuedEntry {
  id: string
  row: NewEntryInput & { id: string; couple_id: string; logged_by: string }
  entry: Entry
  queuedAt: string
}

export interface SupabaseOptions {
  url: string
  anonKey: string
  store?: KeyValueStore
  client?: SupabaseClient
}

const toError = (err: unknown) => (err instanceof Error ? err : new Error(String(err ?? 'unknown')))

export class SupabaseRepository implements Repository {
  readonly mode = 'supabase' as const
  private client: SupabaseClient
  private queue: WriteQueue<QueuedEntry>
  private queueListeners = new Set<() => void>()
  private signed = new Map<string, { url: string; expires: number }>()
  private coupleId: string | null = null

  constructor(opts: SupabaseOptions) {
    this.client =
      opts.client ??
      createClient(opts.url, opts.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    this.queue = new WriteQueue(QUEUE_KEY, opts.store ?? (typeof localStorage !== 'undefined' ? localStorage : memoryStore()))
  }

  // ------------------------------------------------------------------ session
  async getSession(): Promise<AuthSession | null> {
    const { data } = await this.client.auth.getSession()
    return data.session ? { user: { id: data.session.user.id, email: data.session.user.email } } : null
  }
  onAuthStateChange(cb: (s: AuthSession | null) => void) {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      cb(session ? { user: { id: session.user.id, email: session.user.email } } : null)
    })
    return () => data.subscription.unsubscribe()
  }
  async signIn(email: string, password: string): Promise<Result<AuthSession>> {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password })
    if (error) return fail(friendlyMessage(error))
    return ok({ user: { id: data.user.id, email: data.user.email } })
  }
  async signUp(email: string, password: string): Promise<Result<{ needsConfirmation: boolean }>> {
    const { data, error } = await this.client.auth.signUp({ email, password })
    if (error) return fail(friendlyMessage(error))
    return ok({ needsConfirmation: data.session === null })
  }
  async sendMagicLink(email: string): Promise<Result> {
    const redirectTo = typeof location !== 'undefined' ? location.origin + location.pathname : undefined
    const { error } = await this.client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } })
    if (error) return fail(friendlyMessage(error))
    return ok(undefined)
  }
  async signOut() {
    await this.client.auth.signOut()
  }

  // ------------------------------------------------------------------ pairing
  private async uid(): Promise<string | null> {
    const { data } = await this.client.auth.getUser()
    return data.user?.id ?? null
  }
  async loadRoom(): Promise<Room | null> {
    const uid = await this.uid()
    if (!uid) return null
    const { data: me } = await this.client.from('users').select('couple_id').eq('id', uid).maybeSingle()
    const cid = (me?.couple_id as string | null) ?? null
    this.coupleId = cid
    if (!cid) return null
    const [players, categories, entries, rewards, couple] = await Promise.all([
      this.client.from('users').select('*').eq('couple_id', cid),
      this.client.from('categories').select('*').eq('couple_id', cid).order('sort'),
      this.client.from('entries').select('*').eq('couple_id', cid).order('created_at', { ascending: false }).limit(2000),
      this.client.from('rewards').select('*').eq('couple_id', cid).order('threshold'),
      this.client.from('couples').select('*').eq('id', cid).maybeSingle(),
    ])
    if (!couple.data) return null
    return {
      couple: couple.data as Couple,
      players: (players.data ?? []) as Player[],
      categories: (categories.data ?? []) as Category[],
      entries: (entries.data ?? []) as Entry[],
      rewards: (rewards.data ?? []) as Reward[],
    }
  }
  async createRoom(displayName: string): Promise<Result<Couple>> {
    const { data, error } = await this.client.rpc('create_couple', { p_display_name: displayName, p_locale: getLocale() })
    return error ? fail(error.message) : ok(data as unknown as Couple)
  }
  async joinRoom(code: string, displayName: string): Promise<Result<Couple>> {
    const { data, error } = await this.client.rpc('join_couple', { p_invite_code: code, p_display_name: displayName })
    return error ? fail(error.message) : ok(data as unknown as Couple)
  }

  subscribe(onChange: () => void) {
    const cid = this.coupleId
    // Realtime goes through the notification table (migration 0007): every
    // change in the room inserts a room_events row, and INSERT events are
    // RLS-checked, so only members receive them. The caller reloads the room.
    const channel = this.client
      .channel(`room:${cid ?? 'me'}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_events', filter: `couple_id=eq.${cid}` }, onChange)
    channel.subscribe()
    return () => void this.client.removeChannel(channel)
  }

  // ------------------------------------------------------------------ profile
  async updateProfile(patch: ProfilePatch): Promise<Result> {
    const uid = await this.uid()
    if (!uid) return fail('UNAUTHENTICATED: sign in first')
    const { error } = await this.client.from('users').update(patch).eq('id', uid)
    return error ? fail(error.message) : ok(undefined)
  }

  // ------------------------------------------------------------------ entries
  async addEntry(input: NewEntryInput): Promise<Result<Entry>> {
    const uid = await this.uid()
    const cid = await this.requireCouple().catch(() => null)
    if (!uid || !cid) return fail('NOT_PAIRED: join a room first')
    const id = newId()
    const now = new Date().toISOString()
    const row = {
      id,
      couple_id: cid,
      actor_id: input.actor_id,
      target_id: input.target_id,
      category_id: input.category_id,
      category_label: input.category_label,
      points: input.points,
      note: input.note ?? null,
      created_at: input.created_at ?? now,
    }
    const { data, error } = await this.client.from('entries').insert(row).select().single()
    if (error) {
      if (isNetworkError(error)) {
        // Offline: keep it locally, show it immediately, flush when back online.
        const entry: Entry = {
          id,
          couple_id: cid,
          actor_id: row.actor_id,
          target_id: row.target_id,
          logged_by: uid,
          category_id: row.category_id,
          category_label: row.category_label,
          points: row.points,
          note: row.note,
          photo_url: null,
          status: 'active',
          dispute_note: null,
          created_at: row.created_at,
          updated_at: now,
        }
        this.queue.push({ id, row: { ...row, logged_by: uid }, entry, queuedAt: now })
        this.queueListeners.forEach((l) => l())
        return ok(entry)
      }
      return fail(error.message)
    }
    return ok(data as Entry)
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
  /** Send queued writes. Returns the ones the database refused for good. */
  async retryQueue(): Promise<Array<{ id: string; error: string }>> {
    const refused: Array<{ id: string; error: string }> = []
    for (const item of this.queue.list()) {
      const { error } = await this.client.from('entries').insert(item.row).select().single()
      if (!error || errorCode(error)) {
        // Landed, or rejected by a rule (cap, treaty): either way it leaves the queue.
        if (error) refused.push({ id: item.id, error: error.message })
        this.queue.remove(item.id)
      } else if (!isNetworkError(error)) {
        refused.push({ id: item.id, error: error.message })
        this.queue.remove(item.id)
      }
    }
    this.queueListeners.forEach((l) => l())
    return refused
  }

  async updateEntry(id: string, patch: EntryPatch): Promise<Result<Entry>> {
    const { data, error } = await this.client.from('entries').update(patch).eq('id', id).select().single()
    return error ? fail(error.message) : ok(data as Entry)
  }
  async setEntryStatus(id: string, status: Status, comment?: string): Promise<Result<Entry>> {
    const patch = status === 'disputed' ? { status, dispute_note: comment ?? '' } : { status, dispute_note: null }
    const { data, error } = await this.client.from('entries').update(patch).eq('id', id).select().single()
    return error ? fail(error.message) : ok(data as Entry)
  }
  async deleteEntry(id: string): Promise<Result> {
    const { error, count } = await this.client.from('entries').delete({ count: 'exact' }).eq('id', id)
    if (error) return fail(error.message)
    return count === 0 ? fail('ONLY_LOGGER: only the person who logged this can delete it') : ok(undefined)
  }

  // ------------------------------------------------------- categories & rewards
  async saveCategory(input: CategoryInput): Promise<Result<Category>> {
    const cid = await this.requireCouple()
    const row = { ...input, couple_id: cid, type: input.default_points > 0 ? 'good' : 'bad' }
    const q = input.id
      ? this.client.from('categories').update(row).eq('id', input.id).select().single()
      : this.client.from('categories').insert(row).select().single()
    const { data, error } = await q
    return error ? fail(error.message) : ok(data as Category)
  }
  async deleteCategory(id: string): Promise<Result> {
    const { error } = await this.client.from('categories').delete().eq('id', id)
    return error ? fail(error.message) : ok(undefined)
  }
  async saveReward(input: RewardInput): Promise<Result<Reward>> {
    const cid = await this.requireCouple()
    const row = { threshold: input.threshold, title: input.title, emoji: input.emoji, sort: input.sort, couple_id: cid }
    const q = input.id
      ? this.client.from('rewards').update(row).eq('id', input.id).select().single()
      : this.client.from('rewards').insert(row).select().single()
    const { data, error } = await q
    return error ? fail(error.message) : ok(data as Reward)
  }
  async deleteReward(id: string): Promise<Result> {
    const { error } = await this.client.from('rewards').delete().eq('id', id)
    return error ? fail(error.message) : ok(undefined)
  }
  async claimReward(id: string): Promise<Result> {
    const uid = await this.uid()
    const { error } = await this.client.from('rewards').update({ claimed_by: uid, claimed_at: new Date().toISOString() }).eq('id', id)
    return error ? fail(error.message) : ok(undefined)
  }
  async unclaimReward(id: string): Promise<Result> {
    const { error } = await this.client.from('rewards').update({ claimed_by: null, claimed_at: null }).eq('id', id)
    return error ? fail(error.message) : ok(undefined)
  }

  // ------------------------------------------------------------------ health
  async setFrozen(frozen: boolean): Promise<Result> {
    const { error } = await this.client.rpc('set_frozen', { p_frozen: frozen })
    return error ? fail(error.message) : ok(undefined)
  }
  async resetSeason(): Promise<Result> {
    const { error } = await this.client.rpc('reset_season')
    return error ? fail(error.message) : ok(undefined)
  }
  async loadAudit(): Promise<AuditRow[]> {
    // Users without a room (or outsiders) simply have nothing to see.
    const cid = this.coupleId ?? (await this.loadRoom())?.couple.id ?? null
    if (!cid) return []
    const { data, error } = await this.client.from('audit_log').select('*').eq('couple_id', cid).order('id', { ascending: false }).limit(300)
    if (error) throw toError(error)
    return data as AuditRow[]
  }

  // ------------------------------------------------------------------ demo
  async loadDemo(): Promise<Result> {
    const { error } = await this.client.rpc('seed_demo')
    return error ? fail(error.message) : ok(undefined)
  }
  async removeDemo(): Promise<Result<number>> {
    const { data, error } = await this.client.rpc('remove_demo')
    return error ? fail(error.message) : ok(Number(data ?? 0))
  }

  // ------------------------------------------------------------------ photos
  async uploadPhoto(entryId: string, blob: Blob): Promise<Result<string>> {
    const cid = await this.requireCouple()
    const path = `${cid}/${entryId}.jpg`
    const { error } = await this.client.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true })
    return error ? fail(error.message) : ok(path)
  }
  async photoUrl(path: string | null): Promise<string | null> {
    if (!path) return null
    const hit = this.signed.get(path)
    if (hit && hit.expires > Date.now()) return hit.url
    const { data, error } = await this.client.storage.from(BUCKET).createSignedUrl(path, 3600)
    if (error || !data) return null
    this.signed.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60_000 })
    return data.signedUrl
  }

  private async requireCouple(): Promise<string> {
    if (!this.coupleId) {
      this.coupleId = (await this.loadRoom())?.couple.id ?? null
    }
    if (!this.coupleId) throw new Error('NOT_PAIRED: join a room first')
    return this.coupleId
  }
}
