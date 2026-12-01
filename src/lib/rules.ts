// Relationship-health rules, shared by the local demo backend and the
// self-hosted server. The SQL triggers (supabase/migrations/0002) implement the
// same rules for Supabase. Every function returns 'CODE: detail' when the
// action is not allowed, or null when it is.
import { DAILY_NEG_CAP, MAX_NOTE, MAX_POINTS, negativeUsedToday } from './scoring.ts'
import type { CategoryInput, Couple, Entry, EntryPatch, RewardInput, Status } from './types.ts'

export type RuleFailure = string

export const ruleError = (code: string, detail: string): RuleFailure => `${code}: ${detail}`

/** Points belong to the actor; new entries are capped per person per day. */
export function checkNewEntry(
  couple: Pick<Couple, 'frozen'>,
  /** Today's entries are enough for the cap check. */
  entries: Pick<Entry, 'actor_id' | 'points' | 'status' | 'created_at'>[],
  actorId: string,
  points: number,
  note?: string | null,
  now = new Date(),
): RuleFailure | null {
  if (points === 0 || Math.abs(points) > MAX_POINTS) return ruleError('INVALID_POINTS', 'points must be between 1 and 50')
  if (note && note.length > MAX_NOTE) return ruleError('INVALID_NOTE', 'note is too long')
  if (couple.frozen) return ruleError('PEACE_TREATY', 'scoring is paused')
  if (points < 0 && negativeUsedToday(entries, actorId, now) - points > DAILY_NEG_CAP) return ruleError('DAILY_CAP', 'too many bad points today')
  return null
}

/** Only the affected partner may dispute / accept / forgive. */
export function checkStatusChange(entry: Entry, meId: string, status: Status, comment?: string): RuleFailure | null {
  if (entry.target_id !== meId) return ruleError('ONLY_TARGET', 'only the affected partner can change the status')
  if (status === 'forgiven' && entry.points >= 0) return ruleError('FORGIVE_NEGATIVE_ONLY', 'only bad deeds can be forgiven')
  if (status === 'disputed' && !(comment ?? '').trim()) return ruleError('DISPUTE_NEEDS_NOTE', 'a dispute needs a comment')
  return null
}

/** Applies a status change to an entry (after checkStatusChange). */
export function applyStatus(entry: Entry, status: Status, comment?: string): Entry {
  return {
    ...entry,
    status,
    // Accepted entries clear the comment; it lives on in the audit log.
    dispute_note: status === 'disputed' ? (comment ?? '').trim().slice(0, MAX_NOTE) : null,
  }
}

/** Only the logger may edit content, and the sign of the points is fixed. */
export function checkContentEdit(entry: Entry, meId: string, patch: EntryPatch): RuleFailure | null {
  const changes =
    (patch.points !== undefined && patch.points !== entry.points) ||
    (patch.note !== undefined && patch.note !== entry.note) ||
    (patch.photo_url !== undefined && patch.photo_url !== entry.photo_url) ||
    (patch.category_label !== undefined && patch.category_label !== entry.category_label) ||
    (patch.category_id !== undefined && patch.category_id !== null && patch.category_id !== entry.category_id)
  if (!changes) return null
  if (entry.logged_by !== meId) return ruleError('ONLY_LOGGER', 'only the person who logged this can edit it')
  if (patch.points !== undefined && Math.sign(patch.points) !== Math.sign(entry.points)) return ruleError('SIGN_LOCKED', 'the sign of the points is fixed')
  if (patch.points !== undefined && (patch.points === 0 || Math.abs(patch.points) > MAX_POINTS)) return ruleError('INVALID_POINTS', 'points must be between 1 and 50')
  if (patch.note !== undefined && patch.note !== null && patch.note.length > MAX_NOTE) return ruleError('INVALID_NOTE', 'note is too long')
  return null
}

/** Applies a content edit (after checkContentEdit). */
export function applyContentEdit(entry: Entry, patch: EntryPatch, now = new Date()): Entry {
  return { ...entry, ...patch, note: patch.note === undefined ? entry.note : patch.note, updated_at: now.toISOString() }
}

export function checkDelete(entry: Entry, meId: string): RuleFailure | null {
  if (entry.logged_by !== meId) return ruleError('ONLY_LOGGER', 'only the person who logged this can delete it')
  return null
}

export function checkName(name: string | undefined | null): RuleFailure | null {
  if (!name || !name.trim()) return ruleError('INVALID_NAME', 'name cannot be empty')
  return null
}

export function checkCategory(input: CategoryInput): RuleFailure | null {
  if (input.default_points === 0 || Math.abs(input.default_points) > MAX_POINTS) return ruleError('INVALID_POINTS', 'points must be between 1 and 50')
  if (!input.name?.trim()) return ruleError('INVALID_NAME', 'name cannot be empty')
  return null
}

export function checkReward(input: RewardInput): RuleFailure | null {
  if (!(input.threshold > 0) || !input.title?.trim()) return ruleError('INVALID_REWARD', 'threshold and title required')
  return null
}
