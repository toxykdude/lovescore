// RoomProvider owns session + room state for the whole app. Components read
// from here and call actions; every action goes through the repository, which
// is the self-hosted server, Supabase, or the local demo backend.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRepository, setMode as persistMode, type Mode } from '../lib/repo'
import { friendlyMessage } from '../lib/repo/errors'
import type { Repository, Result } from '../lib/repo/types'
import { useT } from '../i18n'
import type { AuditRow, AuthSession, CategoryInput, Couple, Entry, EntryPatch, NewEntryInput, Player, ProfilePatch, RewardInput, Room, Status } from '../lib/types'
import { isNetworkError } from '../lib/queue'
import { useToast } from './ToastProvider'

export type AppStatus = 'loading' | 'anon' | 'unpaired' | 'ready' | 'error'

export interface RoomActions {
  signIn: (email: string, password: string) => Promise<Result<AuthSession>>
  signUp: (email: string, password: string) => Promise<Result<{ needsConfirmation: boolean }>>
  sendMagicLink: (email: string) => Promise<Result>
  createRoom: (displayName: string) => Promise<Result<Couple>>
  joinRoom: (code: string, displayName: string) => Promise<Result<Couple>>
  addEntry: (input: NewEntryInput) => Promise<Entry | null>
  updateEntry: (id: string, patch: EntryPatch) => Promise<boolean>
  setEntryStatus: (id: string, status: Status, comment?: string) => Promise<boolean>
  deleteEntry: (id: string) => Promise<boolean>
  cancelQueued: (id: string) => void
  saveCategory: (input: CategoryInput) => Promise<boolean>
  deleteCategory: (id: string) => Promise<boolean>
  saveReward: (input: RewardInput) => Promise<boolean>
  deleteReward: (id: string) => Promise<boolean>
  claimReward: (id: string) => Promise<boolean>
  unclaimReward: (id: string) => Promise<boolean>
  setFrozen: (frozen: boolean) => Promise<boolean>
  resetSeason: () => Promise<boolean>
  updateProfile: (patch: ProfilePatch) => Promise<boolean>
  loadDemo: () => Promise<boolean>
  removeDemo: () => Promise<number | null>
  loadAudit: () => Promise<AuditRow[]>
  uploadPhoto: (entryId: string, blob: Blob) => Promise<string | null>
  signOut: () => Promise<void>
  switchDemoUser: (userId: string) => Promise<void>
  /** Switch backend ('local' forces demo, 'auto' clears the override) and reload. */
  setMode: (mode: Mode | 'auto') => void
}

interface RoomContextValue {
  status: AppStatus
  error: string | null
  session: AuthSession | null
  me: Player | null
  partner: Player | null
  room: Room | null
  /** Entries written offline that have not reached the server yet. */
  pending: Entry[]
  online: boolean
  /** True while showing a cached snapshot before the fresh one arrives. */
  stale: boolean
  mode: Mode | null
  /** Null until the backend has been detected (async). */
  repo: Repository | null
  reload: () => Promise<void>
  actions: RoomActions
}

const RoomContext = createContext<RoomContextValue | null>(null)

const snapshotKey = (uid: string) => `lovescore.snapshot.${uid}`
const readSnapshot = (uid: string): Room | null => {
  try {
    const raw = localStorage.getItem(snapshotKey(uid))
    return raw ? (JSON.parse(raw) as Room) : null
  } catch {
    return null
  }
}
const writeSnapshot = (uid: string, room: Room | null) => {
  try {
    if (room) localStorage.setItem(snapshotKey(uid), JSON.stringify(room))
    else localStorage.removeItem(snapshotKey(uid))
  } catch {
    /* quota or privacy mode: the app still works without a snapshot */
  }
}

/** Placeholder until the backend has been detected; nothing in the UI is clickable before that. */
const NOT_READY = { ok: false, error: 'NOT_READY: still loading' } as const
const LOADING_ACTIONS: RoomActions = new Proxy({} as RoomActions, {
  get: (_target, prop) =>
    prop === 'cancelQueued' || prop === 'setMode' || prop === 'switchDemoUser'
      ? () => {}
      : prop === 'loadAudit'
        ? async () => []
        : async () => NOT_READY,
})

const byNewest = (a: Entry, b: Entry) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()

export function RoomProvider({ children }: { children: ReactNode }) {
  const { t } = useT()
  const toast = useToast()
  const [repo, setRepo] = useState<Repository | null>(null)
  const [status, setStatus] = useState<AppStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<AuthSession | null>(null)
  const [room, setRoom] = useState<Room | null>(null)
  const [stale, setStale] = useState(false)
  const [pending, setPending] = useState<Entry[]>([])
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const uidRef = useRef<string | null>(null)
  const roomRef = useRef<Room | null>(null)
  const reloadTimer = useRef<number | null>(null)

  // Backend detection is async (a same-origin server is probed).
  useEffect(() => {
    let alive = true
    void createRepository().then((r) => alive && setRepo(r))
    return () => {
      alive = false
    }
  }, [])

  const applyRoom = useCallback((next: Room | null) => {
    roomRef.current = next
    setRoom(next)
    setStale(false)
    if (uidRef.current) writeSnapshot(uidRef.current, next)
    setStatus(next ? 'ready' : 'unpaired')
  }, [])

  const reload = useCallback(async () => {
    if (!repo) return
    try {
      const next = await repo.loadRoom()
      if (next) setPending(repo.queuedEntries())
      applyRoom(next)
      setError(null)
    } catch (e) {
      // Offline with a cached snapshot: keep showing it, flag it as stale.
      if (isNetworkError(e) && roomRef.current) {
        setStale(true)
        return
      }
      setError(friendlyMessage(e))
      setStatus((s) => (s === 'ready' ? s : 'error'))
    }
  }, [repo, applyRoom])

  const boot = useCallback(async () => {
    if (!repo) return
    setStatus('loading')
    const s = await repo.getSession()
    setSession(s)
    if (!s) {
      setStatus('anon')
      return
    }
    uidRef.current = s.user.id
    const cached = readSnapshot(s.user.id)
    if (cached) {
      setRoom(cached)
      setStale(true)
      setStatus('ready')
    }
    setPending(repo.queuedEntries())
    await reload()
  }, [repo, reload])

  useEffect(() => {
    if (!repo) return
    void boot()
    const offAuth = repo.onAuthStateChange((s) => {
      if (!s) {
        if (uidRef.current) writeSnapshot(uidRef.current, null)
        setSession(null)
        setRoom(null)
        setStatus('anon')
        return
      }
      if (s.user.id !== uidRef.current) void boot()
    })
    return () => offAuth()
  }, [boot, repo])

  // Realtime + lifecycle refreshes.
  useEffect(() => {
    if (!repo || (status !== 'ready' && status !== 'unpaired')) return
    const schedule = () => {
      if (reloadTimer.current) window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => void reload(), 180)
    }
    const unsub = repo.subscribe(schedule)
    const offQueue = repo.onQueueChange(() => setPending(repo.queuedEntries()))
    const onOnline = () => {
      setOnline(true)
      void repo.retryQueue().then((refused) => {
        refused.forEach((r) => toast.show(friendlyMessage(r.error), 'bad'))
        void reload()
      })
    }
    const onOffline = () => setOnline(false)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      unsub()
      offQueue()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisible)
      if (reloadTimer.current) window.clearTimeout(reloadTimer.current)
    }
  }, [status, repo, reload, toast])

  useEffect(() => void (roomRef.current = room), [room])

  const mergeEntry = useCallback((entry: Entry) => {
    setRoom((r) => (r ? { ...r, entries: [entry, ...r.entries.filter((e) => e.id !== entry.id)].sort(byNewest) } : r))
  }, [])

  const failWith = useCallback((error: string) => toast.show(friendlyMessage(error), 'bad'), [toast])

  const run = useCallback(
    async (p: Promise<Result<unknown>>, okMessage?: string): Promise<boolean> => {
      const r = await p
      if (r.ok) {
        if (okMessage) toast.show(okMessage, 'good')
        return true
      }
      failWith(r.error)
      return false
    },
    [failWith],
  )

  const actions = useMemo<RoomActions>(
    () => (repo ? ({
      async signIn(email, password) {
        const r = await repo!.signIn(email, password)
        if (r.ok) await reload()
        return r
      },
      signUp: (email, password) => repo!.signUp(email, password),
      sendMagicLink: (email) => repo!.sendMagicLink(email),
      async createRoom(displayName) {
        const r = await repo!.createRoom(displayName)
        if (r.ok) await reload()
        return r
      },
      async joinRoom(code, displayName) {
        const r = await repo!.joinRoom(code.trim().toUpperCase(), displayName)
        if (r.ok) await reload()
        return r
      },
      async addEntry(input) {
        const r = await repo!.addEntry(input)
        if (!r.ok) {
          failWith(r.error)
          return null
        }
        mergeEntry(r.value)
        return r.value
      },
      async updateEntry(id, patch) {
        const r = await repo!.updateEntry(id, patch)
        if (r.ok) mergeEntry(r.value)
        return run(Promise.resolve(r))
      },
      async setEntryStatus(id, status, comment) {
        const r = await repo!.setEntryStatus(id, status, comment)
        if (r.ok) mergeEntry(r.value)
        return run(Promise.resolve(r))
      },
      deleteEntry: (id) => run(repo!.deleteEntry(id)),
      cancelQueued: (id) => repo!.cancelQueued(id),
      saveCategory: (input) => run(repo!.saveCategory(input)),
      deleteCategory: (id) => run(repo!.deleteCategory(id)),
      saveReward: (input) => run(repo!.saveReward(input)),
      deleteReward: (id) => run(repo!.deleteReward(id)),
      claimReward: (id) => run(repo!.claimReward(id), t('rewards.claimedToast')),
      unclaimReward: (id) => run(repo!.unclaimReward(id)),
      setFrozen: (frozen) => run(repo!.setFrozen(frozen), frozen ? t('settings.peaceOnToast') : t('settings.peaceOffToast')),
      resetSeason: () => run(repo!.resetSeason(), t('settings.newSeasonToast')),
      updateProfile: (patch) => run(repo!.updateProfile(patch), t('settings.savedToast')),
      loadDemo: () => run(repo!.loadDemo(), t('settings.demoAddedToast')),
      async removeDemo() {
        const r = await repo!.removeDemo()
        return r.ok ? r.value : (failWith(r.error), null)
      },
      loadAudit: () => repo!.loadAudit(),
      async uploadPhoto(entryId, blob) {
        const r = await repo!.uploadPhoto(entryId, blob)
        if (!r.ok) {
          failWith(r.error)
          return null
        }
        return r.value
      },
      async signOut() {
        if (uidRef.current) writeSnapshot(uidRef.current, null)
        await repo!.signOut()
      },
      async switchDemoUser(userId) {
        await repo!.switchUser?.(userId)
      },
      setMode(mode) {
        persistMode(mode)
        window.location.reload()
      },
    }) : LOADING_ACTIONS),
    [repo, reload, mergeEntry, failWith, run, t],
  )

  const me = useMemo(() => room?.players.find((p) => p.id === session?.user.id) ?? null, [room, session])
  const partner = useMemo(() => room?.players.find((p) => p.id !== session?.user.id) ?? null, [room, session])

  const value = useMemo<RoomContextValue>(
    () => ({ status, error, session, me, partner, room, pending, online, stale, mode: repo?.mode ?? null, repo, reload, actions }),
    [status, error, session, me, partner, room, pending, online, stale, repo, reload, actions],
  )
  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>
}

export function useRoom(): RoomContextValue {
  const ctx = useContext(RoomContext)
  if (!ctx) throw new Error('useRoom must be used inside <RoomProvider>')
  return ctx
}
