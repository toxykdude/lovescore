// Domain types. Field names mirror the database columns one-to-one so rows
// can flow from Supabase (or the local demo store) into the UI unmapped.

export type Status = 'active' | 'disputed' | 'forgiven'
export type EntryType = 'good' | 'bad'
export type Range = 'today' | 'week' | 'month' | 'all'

export interface Couple {
  id: string
  created_at: string
  season_start: string
  invite_code: string
  frozen: boolean
  frozen_by: string | null
}

export interface Player {
  id: string
  couple_id: string | null
  display_name: string
  color: string
  avatar: string
  created_at?: string
}

export interface Category {
  id: string
  couple_id: string
  name: string
  emoji: string
  default_points: number
  type: EntryType
  sort: number
}

export interface Entry {
  id: string
  couple_id: string
  actor_id: string
  target_id: string
  logged_by: string
  category_id: string | null
  category_label: string | null
  points: number
  note: string | null
  photo_url: string | null
  status: Status
  dispute_note: string | null
  created_at: string
  updated_at: string
}

export interface Reward {
  id: string
  couple_id: string
  threshold: number
  title: string
  emoji: string
  claimed_by: string | null
  claimed_at: string | null
  sort: number
}

export type AuditAction = 'insert' | 'update' | 'delete'

export interface AuditRow {
  id: number
  couple_id: string
  table_name: string
  record_id: string | null
  action: AuditAction
  by_user: string | null
  at: string
  detail: { old?: unknown; new?: unknown }
}

/** Everything the app needs for one couple, in one shape. */
export interface Room {
  couple: Couple
  players: Player[]
  categories: Category[]
  entries: Entry[]
  rewards: Reward[]
}

export interface AuthSession {
  user: { id: string; email?: string }
}

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string }

/** What the UI sends when logging an action. */
export interface NewEntryInput {
  actor_id: string
  target_id: string
  category_id: string | null
  category_label: string | null
  points: number
  note?: string | null
  /** ISO timestamp; defaults to now. Preserved through the offline queue. */
  created_at?: string
}

export interface EntryPatch {
  points?: number
  note?: string | null
  category_id?: string | null
  category_label?: string | null
  photo_url?: string | null
}

export interface CategoryInput {
  id?: string
  name: string
  emoji: string
  default_points: number
  type: EntryType
  sort: number
}

export interface RewardInput {
  id?: string
  threshold: number
  title: string
  emoji: string
  sort: number
}

export interface ProfilePatch {
  display_name: string
  color: string
  avatar: string
}
