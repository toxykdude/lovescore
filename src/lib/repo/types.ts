// The one interface the UI talks to. Two implementations:
//   SupabaseRepository — the real backend (Postgres, Auth, Realtime, RLS)
//   LocalRepository    — demo mode (localStorage + BroadcastChannel), same rules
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
  Result,
  Reward,
  RewardInput,
  Room,
  Status,
} from '../types'

export interface Repository {
  readonly mode: 'supabase' | 'local'

  // Session
  getSession(): Promise<AuthSession | null>
  onAuthStateChange(cb: (s: AuthSession | null) => void): () => void
  signIn(email: string, password: string): Promise<Result<AuthSession>>
  signUp(email: string, password: string): Promise<Result<{ needsConfirmation: boolean }>>
  sendMagicLink(email: string): Promise<Result>
  signOut(): Promise<void>

  // Pairing
  loadRoom(): Promise<Room | null>
  createRoom(displayName: string): Promise<Result<Couple>>
  joinRoom(code: string, displayName: string): Promise<Result<Couple>>
  inviteUrl(code: string): string

  // Realtime: call back whenever anything in the room may have changed.
  subscribe(onChange: () => void): () => void

  // Profile
  updateProfile(patch: ProfilePatch): Promise<Result>

  // Entries. addEntry may queue the write when offline (see queuedEntries).
  addEntry(input: NewEntryInput): Promise<Result<Entry>>
  queuedEntries(): Entry[]
  onQueueChange(cb: () => void): () => void
  /** Sends queued writes. Returns the ones the database refused for good. */
  retryQueue(): Promise<Array<{ id: string; error: string }>>
  cancelQueued(id: string): void
  updateEntry(id: string, patch: EntryPatch): Promise<Result<Entry>>
  setEntryStatus(id: string, status: Status, comment?: string): Promise<Result<Entry>>
  deleteEntry(id: string): Promise<Result>

  // Categories & rewards
  saveCategory(input: CategoryInput): Promise<Result<Category>>
  deleteCategory(id: string): Promise<Result>
  saveReward(input: RewardInput): Promise<Result<Reward>>
  deleteReward(id: string): Promise<Result>
  claimReward(id: string): Promise<Result>
  unclaimReward(id: string): Promise<Result>

  // Relationship health
  setFrozen(frozen: boolean): Promise<Result>
  resetSeason(): Promise<Result>

  // Transparency
  loadAudit(): Promise<AuditRow[]>

  // Demo data
  loadDemo(): Promise<Result>
  removeDemo(): Promise<Result<number>>

  // Photos: returns the stored path; photoUrl resolves it to something displayable.
  uploadPhoto(entryId: string, blob: Blob): Promise<Result<string>>
  photoUrl(path: string | null): Promise<string | null>

  /** Demo mode only: look at the room as the other partner. */
  switchUser?(userId: string): Promise<void>
}

export type { Result }
export const ok = <T,>(value: T): Result<T> => ({ ok: true, value })
export const fail = (error: string): Result<never> => ({ ok: false, error })
