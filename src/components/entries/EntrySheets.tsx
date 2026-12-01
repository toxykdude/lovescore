import { useEffect, useRef, useState } from 'react'
import { Camera, CloudOff, Pencil, Trash2, X } from 'lucide-react'
import { vibrate as haptics } from '../../lib/haptics'
import { downscale } from '../../lib/photos'
import { MAX_NOTE, MAX_POINTS, splitLabel } from '../../lib/scoring'
import type { Category, Entry } from '../../lib/types'
import { useRoom } from '../../state/RoomProvider'
import { Avatar } from '../ui/Avatar'
import { Button } from '../ui/Button'
import { Select, TextArea } from '../ui/Field'
import { Sheet } from '../ui/Sheet'
import { EntryThumb, playerById } from './EntryCard'
import { WhoToggle, type Who } from './QuickAdd'

// ---------------------------------------------------------------------------
// Entry details + mutual-confirm actions
// ---------------------------------------------------------------------------
export function EntrySheet({ entry, onClose, onEdit }: { entry: Entry | null; onClose: () => void; onEdit: (e: Entry) => void }) {
  const { room, me, pending, actions } = useRoom()
  const [disputing, setDisputing] = useState(false)
  const [comment, setComment] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setDisputing(false)
    setComment('')
    setConfirmDelete(false)
  }, [entry?.id])

  if (!entry || !room || !me) return null
  const actor = playerById(room.players, entry.actor_id)
  const target = playerById(room.players, entry.target_id)
  const logger = playerById(room.players, entry.logged_by)
  const queued = pending.some((p) => p.id === entry.id)
  const iAmTarget = entry.target_id === me.id
  const iAmLogger = entry.logged_by === me.id
  const negative = entry.points < 0
  const split = splitLabel(entry.category_label)

  const setStatus = async (status: Entry['status'], text?: string) => {
    setBusy(true)
    const ok = await actions.setEntryStatus(entry.id, status, text)
    setBusy(false)
    if (ok) {
      haptics(status === 'forgiven' ? [10, 40, 10] : 8)
      onClose()
    }
  }
  const remove = async () => {
    setBusy(true)
    const ok = await actions.deleteEntry(entry.id)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={entry.category_label ?? 'Custom entry'}
        footer={
          queued ? (
            <Button variant="ghost" onClick={() => (actions.cancelQueued(entry.id), onClose())}>
              Cancel sync
            </Button>
          ) : (
            <>
              {iAmLogger && !queued && (
                <>
                  <Button variant="ghost" onClick={() => onEdit(entry)} disabled={busy}>
                    <Pencil className="size-4" aria-hidden /> Edit
                  </Button>
                  <Button variant="danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
                    <Trash2 className="size-4" aria-hidden /> Delete
                  </Button>
                </>
              )}
              {iAmTarget && entry.status === 'active' && negative && (
                <>
                  <Button variant="ghost" onClick={() => setDisputing((d) => !d)} disabled={busy}>
                    <CloudOff className="size-4" aria-hidden /> Dispute
                  </Button>
                  <Button variant="good" onClick={() => void setStatus('forgiven')} disabled={busy}>
                    Forgive 💛
                  </Button>
                </>
              )}
              {iAmTarget && entry.status === 'disputed' && (
                <>
                  <Button variant="primary" onClick={() => void setStatus('active')} disabled={busy}>
                    Accept ✓
                  </Button>
                  {negative && (
                    <Button variant="good" onClick={() => void setStatus('forgiven')} disabled={busy}>
                      Forgive 💛
                    </Button>
                  )}
                </>
              )}
              {iAmTarget && entry.status === 'forgiven' && (
                <Button variant="secondary" onClick={() => void setStatus('active')} disabled={busy}>
                  Restore points
                </Button>
              )}
            </>
          )
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-center gap-3">
            {actor && <Avatar player={actor} />}
            <span className="font-display text-2xl text-muted" aria-hidden>
              →
            </span>
            {target && <Avatar player={target} />}
          </div>
          <p className="text-center text-sm">
            <span className="font-semibold">{actor?.display_name}</span> did this for <span className="font-semibold">{target?.display_name}</span>
          </p>
          <p className="text-center">
            <span className="mr-2 text-3xl" aria-hidden>
              {split.emoji}
            </span>
            <span className={`tabular font-display text-5xl ${entry.points > 0 ? 'text-good-text' : 'text-bad-text'}`}>
              {entry.points > 0 ? `+${entry.points}` : entry.points}
            </span>
          </p>
          {entry.status === 'disputed' && entry.dispute_note && (
            <p className="rounded-2xl bg-bad-soft px-4 py-3 text-sm">
              <span className="font-semibold">Disputed by {target?.display_name}:</span> “{entry.dispute_note}” <span className="text-muted">Points are paused until they accept.</span>
            </p>
          )}
          {entry.status === 'forgiven' && <p className="rounded-2xl bg-line px-4 py-3 text-center text-sm">💛 Forgiven. These points don't count.</p>}
          {queued && <p className="rounded-2xl bg-info-soft px-4 py-3 text-sm text-info">Saved on this phone. It will sync when you're back online.</p>}
          {entry.note && <p className="text-center text-[15px] italic">“{entry.note}”</p>}
          {entry.photo_url && <EntryThumb path={entry.photo_url} className="mx-auto max-h-64 w-auto rounded-2xl" />}

          {disputing && (
            <div className="space-y-2 rounded-2xl border border-line p-3">
              <TextArea label="Why do you disagree?" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={MAX_NOTE} placeholder="Keep it kind — this is about clearing the air, not winning." autoFocus />
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setDisputing(false)}>
                  <X className="size-4" aria-hidden /> Never mind
                </Button>
                <Button size="sm" variant="primary" disabled={!comment.trim() || busy} onClick={() => void setStatus('disputed', comment.trim())}>
                  Send dispute
                </Button>
              </div>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-2 text-xs text-muted">
            <div>
              <dt className="font-semibold text-ink">Happened</dt>
              <dd>{new Date(entry.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Logged by</dt>
              <dd>{logger?.display_name}</dd>
            </div>
          </dl>
          {!iAmTarget && !iAmLogger && <p className="text-center text-xs text-muted">Only {target?.display_name} can dispute or forgive this one.</p>}
        </div>
      </Sheet>
      {confirmDelete && (
        <Sheet
          open
          onClose={() => setConfirmDelete(false)}
          title="Delete this entry?"
          describedBy="del-msg"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Keep it
              </Button>
              <Button variant="danger" onClick={() => void remove()} loading={busy}>
                Delete
              </Button>
            </>
          }
        >
          <p id="del-msg" className="text-sm text-muted">
            The points come off the board. Your partner will see the deletion in the history — nothing is silent here.
          </p>
        </Sheet>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Custom entry (new with note/photo, or editing an existing one)
// ---------------------------------------------------------------------------
export function CustomEntrySheet({
  open,
  onClose,
  initialCategory,
  initialWho = 'me',
  editing,
  onSubmitDone,
}: {
  open: boolean
  onClose: () => void
  initialCategory?: Category | null
  initialWho?: Who
  editing?: Entry | null
  onSubmitDone?: (e: Entry) => void
}) {
  const { room, me, partner, actions, online } = useRoom()
  const [who, setWho] = useState<Who>(initialWho)
  const [categoryId, setCategoryId] = useState<string>(initialCategory?.id ?? '')
  const [type, setType] = useState<'good' | 'bad'>(initialCategory?.type ?? 'good')
  const [amount, setAmount] = useState(Math.abs(initialCategory?.default_points ?? 3))
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setPhoto(null)
    setPreview(null)
    if (editing) {
      setCategoryId(editing.category_id ?? '')
      setType(editing.points > 0 ? 'good' : 'bad')
      setAmount(Math.abs(editing.points))
      setNote(editing.note ?? '')
    } else {
      setCategoryId(initialCategory?.id ?? '')
      setType(initialCategory?.type ?? 'good')
      setAmount(Math.abs(initialCategory?.default_points ?? 3))
      setNote('')
      setWho(initialWho)
    }
  }, [open, editing, initialCategory, initialWho])

  if (!room || !me) return null
  const categories = room.categories
  const selected = categories.find((c) => c.id === categoryId)
  const signLocked = Boolean(editing)

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('That file is not an image.')
      return
    }
    setPhoto(file)
    setPreview(URL.createObjectURL(file))
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      if (editing) {
        const patch = { points: signLocked ? (editing.points > 0 ? amount : -amount) : type === 'good' ? amount : -amount, note: note.trim() || null, category_id: categoryId || null, category_label: selected ? `${selected.emoji} ${selected.name}` : null }
        const ok = await actions.updateEntry(editing.id, patch)
        if (!ok) return
        if (photo && online) {
          const blob = await downscale(photo)
          const path = await actions.uploadPhoto(editing.id, blob)
          if (path) await actions.updateEntry(editing.id, { photo_url: path })
        }
        onSubmitDone?.(editing)
      } else {
        if (!partner) {
          setError('Invite your partner first — every deed is for someone.')
          return
        }
        const actor = who === 'me' ? me : partner
        const target = who === 'me' ? partner : me
        const points = type === 'good' ? amount : -amount
        const entry = await actions.addEntry({ actor_id: actor.id, target_id: target.id, category_id: categoryId || null, category_label: selected ? `${selected.emoji} ${selected.name}` : null, points, note: note.trim() || null })
        if (!entry) return
        if (photo && online) {
          const blob = await downscale(photo)
          const path = await actions.uploadPhoto(entry.id, blob)
          if (path) await actions.updateEntry(entry.id, { photo_url: path })
        }
        onSubmitDone?.(entry)
      }
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit entry' : 'Custom entry'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            {editing ? 'Save changes' : 'Add to the board'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!editing && partner && (
          <div>
            <p className="mb-1.5 text-sm font-semibold">Who did it?</p>
            <WhoToggle actorName={partner.display_name} value={who} onChange={setWho} />
          </div>
        )}
        <Select label="Preset (optional)" value={categoryId} onChange={(e) => {
          const c = categories.find((x) => x.id === e.target.value)
          setCategoryId(e.target.value)
          if (c) {
            setType(c.type)
            setAmount(Math.abs(c.default_points))
          }
        }}>
          <option value="">Custom</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji} {c.name} ({c.type === 'good' ? '+' : ''}{c.default_points})
            </option>
          ))}
        </Select>
        <div>
          <p className="mb-1.5 text-sm font-semibold">Good or not so good?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={type === 'good'} disabled={signLocked} onClick={() => setType('good')} className={`min-h-11 rounded-2xl font-semibold ${type === 'good' ? 'bg-good-soft text-good-text ring-2 ring-good' : 'bg-line text-muted'}`}>
              Good 💗
            </button>
            <button type="button" aria-pressed={type === 'bad'} disabled={signLocked} onClick={() => setType('bad')} className={`min-h-11 rounded-2xl font-semibold ${type === 'bad' ? 'bg-bad-soft text-bad-text ring-2 ring-bad' : 'bg-line text-muted'}`}>
              Not so good 🌫️
            </button>
          </div>
          {signLocked && <p className="mt-1 text-xs text-muted">A deed keeps its nature. Delete it if it was logged wrong.</p>}
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-sm font-semibold">Points</span>
            <span className={`tabular font-display text-2xl ${type === 'good' ? 'text-good-text' : 'text-bad-text'}`} aria-live="polite">
              {type === 'good' ? '+' : '−'}
              {amount}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" aria-label="Fewer points" onClick={() => setAmount((a) => Math.max(1, a - 1))} className="px-4 text-xl">
              −
            </Button>
            <input type="range" min={1} max={MAX_POINTS} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Points" className="min-h-11 flex-1 accent-[var(--accent)]" />
            <Button variant="secondary" aria-label="More points" onClick={() => setAmount((a) => Math.min(MAX_POINTS, a + 1))} className="px-4 text-xl">
              +
            </Button>
          </div>
        </div>
        <TextArea label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_NOTE} placeholder="Made me coffee just the way I like it ☕" />
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Photo (optional)</span>
          {preview ? (
            <div className="relative inline-block">
              <img src={preview} alt="Photo to attach" className="h-40 rounded-2xl object-cover" />
              <button onClick={() => { setPhoto(null); setPreview(null) }} aria-label="Remove photo" className="absolute right-2 top-2 rounded-full bg-ink/70 p-1.5 text-bg">
                <X className="size-4" aria-hidden />
              </button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={!online}>
              <Camera className="size-4" aria-hidden /> {online ? 'Add a photo' : 'Photos need a connection'}
            </Button>
          )}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
        </div>
        {error && (
          <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-2.5 text-sm font-semibold text-bad-text">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  )
}

