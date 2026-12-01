// SQLite-backed data layer. Every operation is scoped to the caller's couple
// and writes to an append-only audit log, mirroring what the SQL triggers do
// for Supabase. Rules come from src/lib/rules.ts (shared with the local backend).
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEMO_NOTE, defaultPresets, defaultRewards, demoEntriesFor } from '../src/lib/demo.ts'
import { applyContentEdit, applyStatus, checkCategory, checkContentEdit, checkDelete, checkNewEntry, checkReward, checkStatusChange, checkName } from '../src/lib/rules.ts'
import type { AuditRow, Category, CategoryInput, Couple, Entry, EntryPatch, NewEntryInput, Player, ProfilePatch, Reward, RewardInput, Room, Status } from '../src/lib/types.ts'

/** Error that maps to an HTTP status and a `CODE: detail` message the client understands. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'ApiError'
  }
}

export interface Session {
  playerId: string
  coupleId: string
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS couples (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, season_start TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE, frozen INTEGER NOT NULL DEFAULT 0, frozen_by TEXT
);
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY, couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL, color TEXT NOT NULL, avatar TEXT NOT NULL,
  created_at TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY, couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  name TEXT NOT NULL, emoji TEXT NOT NULL, default_points INTEGER NOT NULL, type TEXT NOT NULL, sort INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY, couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL, target_id TEXT NOT NULL, logged_by TEXT NOT NULL,
  category_id TEXT, category_label TEXT, points INTEGER NOT NULL, note TEXT, photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'active', dispute_note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_couple ON entries(couple_id, created_at DESC);
CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY, couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  threshold INTEGER NOT NULL, title TEXT NOT NULL, emoji TEXT NOT NULL,
  claimed_by TEXT, claimed_at TEXT, sort INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, couple_id TEXT NOT NULL, table_name TEXT NOT NULL,
  record_id TEXT, action TEXT NOT NULL, by_user TEXT, at TEXT NOT NULL, detail TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_couple ON audit_log(couple_id, id DESC);
`

/** Maps a shared rule failure ("CODE: detail") to an HTTP error. */
export function ruleToApi(failure: string): ApiError {
  const code = failure.split(':')[0]!
  const detail = failure.slice(code.length + 1).trim()
  const status = code === 'ROOM_FULL' || code === 'ALREADY_PAIRED' ? 409 : code.startsWith('ONLY_') ? 403 : 400
  return new ApiError(status, code, detail)
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const inviteCode = () => Array.from({ length: 6 }, () => INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)]).join('')
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const now = () => new Date().toISOString()

type Row = Record<string, unknown>
const coupleFromRow = (r: Row): Couple => ({
  id: r.id as string,
  created_at: r.created_at as string,
  season_start: r.season_start as string,
  invite_code: r.invite_code as string,
  frozen: Boolean(r.frozen),
  frozen_by: (r.frozen_by as string | null) ?? null,
})

export class Store {
  private readonly db: DatabaseSync

  constructor(readonly dataDir: string) {
    mkdirSync(dataDir, { recursive: true })
    this.db = new DatabaseSync(join(dataDir, 'lovescore.sqlite'))
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec(SCHEMA)
  }

  close() {
    this.db.close()
  }

  // ------------------------------------------------------------------ auth
  /** Creates a room and its first member. Returns the member's secret token once. */
  createRoom(displayName: string, locale: string): { token: string; playerId: string; couple: Couple } {
    if (checkName(displayName)) throw new ApiError(400, 'INVALID_NAME', 'name cannot be empty')
    const token = randomBytes(32).toString('base64url')
    const at = now()
    const couple: Couple = { id: randomUUID(), created_at: at, season_start: at, invite_code: inviteCode(), frozen: false, frozen_by: null }
    let code = couple.invite_code
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        this.run('INSERT INTO couples (id, created_at, season_start, invite_code, frozen) VALUES (?, ?, ?, ?, 0)', couple.id, at, at, code)
        break
      } catch {
        code = inviteCode()
      }
    }
    const player = this.insertPlayer(couple.id, displayName, token, '#e0457b', '🦊')
    this.audit(couple.id, 'couples', couple.id, 'insert', player.id, { old: null, new: { ...couple, invite_code: code } })
    for (const [i, c] of defaultPresets(locale === 'es' ? 'es' : 'en').entries()) {
      const cat: Category = { ...c, id: randomUUID(), couple_id: couple.id, sort: i }
      this.run('INSERT INTO categories (id, couple_id, name, emoji, default_points, type, sort) VALUES (?, ?, ?, ?, ?, ?, ?)', cat.id, couple.id, cat.name, cat.emoji, cat.default_points, cat.type, cat.sort)
      this.audit(couple.id, 'categories', cat.id, 'insert', player.id, { old: null, new: cat })
    }
    for (const [i, r] of defaultRewards(locale === 'es' ? 'es' : 'en').entries()) {
      const reward: Reward = { ...r, id: randomUUID(), couple_id: couple.id, claimed_by: null, claimed_at: null, sort: i }
      this.run('INSERT INTO rewards (id, couple_id, threshold, title, emoji, claimed_by, claimed_at, sort) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)', reward.id, couple.id, reward.threshold, reward.title, reward.emoji, reward.sort)
      this.audit(couple.id, 'rewards', reward.id, 'insert', player.id, { old: null, new: reward })
    }
    return { token, playerId: player.id, couple: { ...couple, invite_code: code } }
  }

  /** Joins a room with its invite code. Rooms hold exactly two people. */
  joinRoom(rawCode: string, displayName: string): { token: string; playerId: string; couple: Couple } {
    if (checkName(displayName)) throw new ApiError(400, 'INVALID_NAME', 'name cannot be empty')
    const code = rawCode.trim().toUpperCase()
    const row = this.get('SELECT * FROM couples WHERE invite_code = ?', code)
    if (!row) throw new ApiError(404, 'INVALID_CODE', 'no room with that code')
    const couple = coupleFromRow(row)
    const members = this.all('SELECT id FROM players WHERE couple_id = ?', couple.id)
    if (members.length >= 2) throw new ApiError(409, 'ROOM_FULL', 'this room already has two people')
    const token = randomBytes(32).toString('base64url')
    const player = this.insertPlayer(couple.id, displayName, token, '#2f80ed', '🐼')
    this.audit(couple.id, 'users', player.id, 'insert', player.id, { old: null, new: player })
    return { token, playerId: player.id, couple }
  }

  /** Resolves a bearer token to a member session, or null. */
  authenticate(token: string): Session | null {
    if (!token) return null
    const row = this.get('SELECT id, couple_id FROM players WHERE token_hash = ?', hashToken(token))
    return row ? { playerId: row.id as string, coupleId: row.couple_id as string } : null
  }

  private insertPlayer(coupleId: string, displayName: string, token: string, color: string, avatar: string): Player {
    const player: Player = { id: randomUUID(), couple_id: coupleId, display_name: displayName.trim().slice(0, 24), color, avatar, created_at: now() }
    this.run('INSERT INTO players (id, couple_id, display_name, color, avatar, created_at, token_hash) VALUES (?, ?, ?, ?, ?, ?, ?)', player.id, coupleId, player.display_name, color, avatar, player.created_at!, hashToken(token))
    return player
  }

  // ------------------------------------------------------------------ reads
  getRoom(coupleId: string): Room {
    const couple = this.couple(coupleId)
    const players = this.all('SELECT id, couple_id, display_name, color, avatar, created_at FROM players WHERE couple_id = ?', coupleId) as unknown as Player[]
    const categories = this.all('SELECT * FROM categories WHERE couple_id = ? ORDER BY type, sort', coupleId) as unknown as Category[]
    const entries = this.all('SELECT * FROM entries WHERE couple_id = ? ORDER BY created_at DESC LIMIT 5000', coupleId) as unknown as Entry[]
    const rewards = this.all('SELECT * FROM rewards WHERE couple_id = ? ORDER BY threshold', coupleId) as unknown as Reward[]
    return { couple, players, categories, entries, rewards }
  }

  loadAudit(coupleId: string): AuditRow[] {
    return this.all('SELECT * FROM audit_log WHERE couple_id = ? ORDER BY id DESC LIMIT 300', coupleId).map((r) => ({ ...(r as object as Row), detail: JSON.parse((r.detail as string) || '{}') })) as unknown as AuditRow[]
  }

  // ------------------------------------------------------------------ profile
  updateProfile(s: Session, patch: ProfilePatch): void {
    if (checkName(patch.display_name)) throw new ApiError(400, 'INVALID_NAME', 'name cannot be empty')
    const old = this.player(s.playerId)
    const next: Player = { ...old, display_name: patch.display_name.trim().slice(0, 24), color: patch.color.toLowerCase(), avatar: patch.avatar.slice(0, 8) }
    this.run('UPDATE players SET display_name = ?, color = ?, avatar = ? WHERE id = ?', next.display_name, next.color, next.avatar, s.playerId)
    this.audit(s.coupleId, 'users', s.playerId, 'update', s.playerId, { old, new: next })
  }

  // ------------------------------------------------------------------ entries
  addEntry(s: Session, input: NewEntryInput & { id?: string }): Entry {
    const room = this.getRoom(s.coupleId)
    const denied = checkNewEntry(room.couple, room.entries, input.actor_id, input.points, input.note)
    if (denied) throw ruleToApi(denied)
    const at = now()
    const cat = room.categories.find((c) => c.id === input.category_id) ?? null
    const entry: Entry = {
      id: input.id ?? randomUUID(),
      couple_id: s.coupleId,
      actor_id: input.actor_id,
      target_id: input.target_id,
      logged_by: s.playerId, // server-side, like the SQL trigger
      category_id: input.category_id ?? null,
      category_label: input.category_label ?? (cat ? `${cat.emoji} ${cat.name}` : null),
      points: input.points,
      note: input.note ?? null,
      photo_url: null,
      status: 'active',
      dispute_note: null,
      created_at: input.created_at ?? at,
      updated_at: at,
    }
    this.run(
      'INSERT INTO entries (id, couple_id, actor_id, target_id, logged_by, category_id, category_label, points, note, photo_url, status, dispute_note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      entry.id, entry.couple_id, entry.actor_id, entry.target_id, entry.logged_by, entry.category_id, entry.category_label, entry.points, entry.note, entry.photo_url, entry.status, entry.dispute_note, entry.created_at, entry.updated_at,
    )
    this.audit(s.coupleId, 'entries', entry.id, 'insert', s.playerId, { old: null, new: entry })
    return entry
  }

  updateEntry(s: Session, id: string, patch: EntryPatch): Entry {
    const old = this.entry(s.coupleId, id)
    const denied = checkContentEdit(old, s.playerId, patch)
    if (denied) throw ruleToApi(denied)
    const next = applyContentEdit(old, patch)
    this.run('UPDATE entries SET points = ?, note = ?, photo_url = ?, category_id = ?, category_label = ?, updated_at = ? WHERE id = ?', next.points, next.note, next.photo_url, next.category_id, next.category_label, next.updated_at, id)
    this.audit(s.coupleId, 'entries', id, 'update', s.playerId, { old, new: next })
    return next
  }

  setStatus(s: Session, id: string, status: Status, comment?: string): Entry {
    const old = this.entry(s.coupleId, id)
    const denied = checkStatusChange(old, s.playerId, status, comment)
    if (denied) throw ruleToApi(denied)
    const next = applyStatus(old, status, comment)
    this.run('UPDATE entries SET status = ?, dispute_note = ?, updated_at = ? WHERE id = ?', next.status, next.dispute_note, next.updated_at, id)
    this.audit(s.coupleId, 'entries', id, 'update', s.playerId, { old, new: next })
    return next
  }

  deleteEntry(s: Session, id: string): void {
    const old = this.entry(s.coupleId, id)
    const denied = checkDelete(old, s.playerId)
    if (denied) throw ruleToApi(denied)
    this.run('DELETE FROM entries WHERE id = ? AND couple_id = ?', id, s.coupleId)
    this.audit(s.coupleId, 'entries', id, 'delete', s.playerId, { old, new: null })
  }

  // ------------------------------------------------------- categories & rewards
  saveCategory(s: Session, input: CategoryInput): Category {
    const denied = checkCategory(input)
    if (denied) throw ruleToApi(denied)
    const old = input.id ? (this.get('SELECT * FROM categories WHERE id = ? AND couple_id = ?', input.id, s.coupleId) as unknown as Category | undefined) : undefined
    const next: Category = {
      id: old?.id ?? randomUUID(),
      couple_id: s.coupleId,
      name: input.name.trim().slice(0, 30),
      emoji: input.emoji || '✨',
      default_points: input.default_points,
      type: input.default_points > 0 ? 'good' : 'bad',
      sort: input.sort,
    }
    if (old) this.run('UPDATE categories SET name = ?, emoji = ?, default_points = ?, type = ?, sort = ? WHERE id = ?', next.name, next.emoji, next.default_points, next.type, next.sort, next.id)
    else this.run('INSERT INTO categories (id, couple_id, name, emoji, default_points, type, sort) VALUES (?, ?, ?, ?, ?, ?, ?)', next.id, next.couple_id, next.name, next.emoji, next.default_points, next.type, next.sort)
    this.audit(s.coupleId, 'categories', next.id, old ? 'update' : 'insert', s.playerId, { old: old ?? null, new: next })
    return next
  }

  deleteCategory(s: Session, id: string): void {
    const old = this.get('SELECT * FROM categories WHERE id = ? AND couple_id = ?', id, s.coupleId) as unknown as Category | undefined
    if (!old) throw new ApiError(404, 'NOT_FOUND', 'category not found')
    this.run('DELETE FROM categories WHERE id = ?', id)
    this.run('UPDATE entries SET category_id = NULL WHERE category_id = ? AND couple_id = ?', id, s.coupleId) // label snapshot stays
    this.audit(s.coupleId, 'categories', id, 'delete', s.playerId, { old, new: null })
  }

  saveReward(s: Session, input: RewardInput): Reward {
    const denied = checkReward(input)
    if (denied) throw ruleToApi(denied)
    const old = input.id ? (this.get('SELECT * FROM rewards WHERE id = ? AND couple_id = ?', input.id, s.coupleId) as unknown as Reward | undefined) : undefined
    const next: Reward = {
      id: old?.id ?? randomUUID(),
      couple_id: s.coupleId,
      threshold: input.threshold,
      title: input.title.trim().slice(0, 80),
      emoji: input.emoji || '🎁',
      claimed_by: old?.claimed_by ?? null,
      claimed_at: old?.claimed_at ?? null,
      sort: input.sort,
    }
    if (old) this.run('UPDATE rewards SET threshold = ?, title = ?, emoji = ?, sort = ? WHERE id = ?', next.threshold, next.title, next.emoji, next.sort, next.id)
    else this.run('INSERT INTO rewards (id, couple_id, threshold, title, emoji, claimed_by, claimed_at, sort) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)', next.id, next.couple_id, next.threshold, next.title, next.emoji, next.sort)
    this.audit(s.coupleId, 'rewards', next.id, old ? 'update' : 'insert', s.playerId, { old: old ?? null, new: next })
    return next
  }

  deleteReward(s: Session, id: string): void {
    const old = this.get('SELECT * FROM rewards WHERE id = ? AND couple_id = ?', id, s.coupleId) as unknown as Reward | undefined
    if (!old) throw new ApiError(404, 'NOT_FOUND', 'reward not found')
    this.run('DELETE FROM rewards WHERE id = ?', id)
    this.audit(s.coupleId, 'rewards', id, 'delete', s.playerId, { old, new: null })
  }

  private setClaim(s: Session, id: string, claimed: boolean) {
    const old = this.get('SELECT * FROM rewards WHERE id = ? AND couple_id = ?', id, s.coupleId) as unknown as Reward | undefined
    if (!old) throw new ApiError(404, 'NOT_FOUND', 'reward not found')
    const next: Reward = { ...old, claimed_by: claimed ? s.playerId : null, claimed_at: claimed ? now() : null }
    this.run('UPDATE rewards SET claimed_by = ?, claimed_at = ? WHERE id = ?', next.claimed_by, next.claimed_at, id)
    this.audit(s.coupleId, 'rewards', id, 'update', s.playerId, { old, new: next })
  }
  claimReward(s: Session, id: string) {
    this.setClaim(s, id, true)
  }
  unclaimReward(s: Session, id: string) {
    this.setClaim(s, id, false)
  }

  // ------------------------------------------------------------------ health
  setFrozen(s: Session, frozen: boolean): void {
    const old = this.couple(s.coupleId)
    const next: Couple = { ...old, frozen, frozen_by: frozen ? s.playerId : null }
    this.run('UPDATE couples SET frozen = ?, frozen_by = ? WHERE id = ?', frozen ? 1 : 0, next.frozen_by, s.coupleId)
    this.audit(s.coupleId, 'couples', s.coupleId, 'update', s.playerId, { old, new: next })
  }

  resetSeason(s: Session): void {
    const old = this.couple(s.coupleId)
    const next: Couple = { ...old, season_start: now(), frozen: false, frozen_by: null }
    this.run('UPDATE couples SET season_start = ?, frozen = 0, frozen_by = NULL WHERE id = ?', next.season_start, s.coupleId)
    this.audit(s.coupleId, 'couples', s.coupleId, 'update', s.playerId, { old, new: next })
    for (const r of this.all('SELECT * FROM rewards WHERE couple_id = ? AND claimed_by IS NOT NULL', s.coupleId) as unknown as Reward[]) {
      const cleared: Reward = { ...r, claimed_by: null, claimed_at: null }
      this.run('UPDATE rewards SET claimed_by = NULL, claimed_at = NULL WHERE id = ?', r.id)
      this.audit(s.coupleId, 'rewards', r.id, 'update', s.playerId, { old: r, new: cleared })
    }
  }

  // ------------------------------------------------------------------ demo
  loadDemo(s: Session, locale: string): number {
    const room = this.getRoom(s.coupleId)
    if (room.players.length < 2) throw new ApiError(400, 'NEEDS_PARTNER', 'invite your partner first')
    const suffix = randomUUID().slice(0, 8)
    const entries = demoEntriesFor(room, new Date(), locale === 'es' ? 'es' : 'en').map((e) => ({ ...e, id: `${e.id}-${suffix}`, couple_id: s.coupleId, logged_by: e.logged_by }))
    for (const e of entries) {
      this.run(
        'INSERT INTO entries (id, couple_id, actor_id, target_id, logged_by, category_id, category_label, points, note, photo_url, status, dispute_note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        e.id, e.couple_id, e.actor_id, e.target_id, e.logged_by, e.category_id, e.category_label, e.points, e.note, e.photo_url, e.status, e.dispute_note, e.created_at, e.updated_at,
      )
    }
    this.audit(s.coupleId, 'entries', null, 'insert', s.playerId, { demo: entries.length })
    return entries.length
  }

  removeDemo(s: Session): number {
    const rows = this.all('SELECT id FROM entries WHERE couple_id = ? AND note = ?', s.coupleId, DEMO_NOTE)
    this.run('DELETE FROM entries WHERE couple_id = ? AND note = ?', s.coupleId, DEMO_NOTE)
    if (rows.length) this.audit(s.coupleId, 'entries', null, 'delete', s.playerId, { demo: rows.length })
    return rows.length
  }

  // ------------------------------------------------------------------ photos
  photoFile(coupleId: string, entryId: string): string {
    return join(this.dataDir, 'photos', coupleId, `${entryId}.jpg`)
  }
  savePhoto(coupleId: string, entryId: string, data: Buffer): string {
    const file = this.photoFile(coupleId, entryId)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, data)
    return `api:${coupleId}/${entryId}.jpg`
  }
  readPhoto(coupleId: string, entryId: string): Buffer | null {
    try {
      return readFileSync(this.photoFile(coupleId, entryId))
    } catch {
      return null
    }
  }

  // ------------------------------------------------------------------ internals
  private couple(coupleId: string): Couple {
    const row = this.get('SELECT * FROM couples WHERE id = ?', coupleId)
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'room not found')
    return coupleFromRow(row)
  }
  private player(id: string): Player {
    const row = this.get('SELECT id, couple_id, display_name, color, avatar, created_at FROM players WHERE id = ?', id)
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'player not found')
    return row as unknown as Player
  }
  private entry(coupleId: string, id: string): Entry {
    const row = this.get('SELECT * FROM entries WHERE id = ? AND couple_id = ?', id, coupleId)
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'entry not found')
    return row as unknown as Entry
  }
  private audit(coupleId: string, table: string, recordId: string | null, action: string, byUser: string | null, detail: unknown) {
    this.run('INSERT INTO audit_log (couple_id, table_name, record_id, action, by_user, at, detail) VALUES (?, ?, ?, ?, ?, ?, ?)', coupleId, table, recordId, action, byUser, now(), JSON.stringify(detail))
  }
  private run(sql: string, ...params: SQLInputValue[]) {
    this.db.prepare(sql).run(...params)
  }
  private get(sql: string, ...params: SQLInputValue[]): Row | undefined {
    return this.db.prepare(sql).get(...params) as Row | undefined
  }
  private all(sql: string, ...params: SQLInputValue[]): Row[] {
    return this.db.prepare(sql).all(...params) as Row[]
  }
}
