import { useEffect, useRef, useState } from 'react'
import { Camera, CloudOff, Pencil, Trash2, X } from 'lucide-react'
import { vibrate as haptics } from '../../lib/haptics'
import { downscale } from '../../lib/photos'
import { MAX_NOTE, MAX_POINTS, splitLabel } from '../../lib/scoring'
import { useT } from '../../i18n'
import type { Category, Entry } from '../../lib/types'
import { useRoom } from '../../state/RoomProvider'
import { Avatar } from '../ui/Avatar'
import { Button } from '../ui/Button'
import { Select, TextArea } from '../ui/Field'
import { Sheet } from '../ui/Sheet'
import { EntryThumb, playerById } from './EntryCard'
import { WhoToggle, type Who } from './QuickAdd'
import { displayNote } from '../scoreboard/Nudges'

// ---------------------------------------------------------------------------
// Entry details + mutual-confirm actions
// ---------------------------------------------------------------------------
export function EntrySheet({ entry, onClose, onEdit }: { entry: Entry | null; onClose: () => void; onEdit: (e: Entry) => void }) {
  const { room, me, pending, actions } = useRoom()
  const { t, locale } = useT()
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
        title={entry.category_label ?? t('sheet.customTitle')}
        footer={
          queued ? (
            <Button variant="ghost" onClick={() => (actions.cancelQueued(entry.id), onClose())}>
              {t('sheet.cancelSync')}
            </Button>
          ) : (
            <>
              {iAmLogger && !queued && (
                <>
                  <Button variant="ghost" onClick={() => onEdit(entry)} disabled={busy}>
                    <Pencil className="size-4" aria-hidden /> {t('common.edit')}
                  </Button>
                  <Button variant="danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
                    <Trash2 className="size-4" aria-hidden /> {t('common.delete')}
                  </Button>
                </>
              )}
              {iAmTarget && entry.status === 'active' && negative && (
                <>
                  <Button variant="ghost" onClick={() => setDisputing((d) => !d)} disabled={busy}>
                    <CloudOff className="size-4" aria-hidden /> {t('nudge.dispute')}
                  </Button>
                  <Button variant="good" onClick={() => void setStatus('forgiven')} disabled={busy}>
                    {t('nudge.forgive')}
                  </Button>
                </>
              )}
              {iAmTarget && entry.status === 'disputed' && (
                <>
                  <Button variant="primary" onClick={() => void setStatus('active')} disabled={busy}>
                    {t('sheet.accept')}
                  </Button>
                  {negative && (
                    <Button variant="good" onClick={() => void setStatus('forgiven')} disabled={busy}>
                      {t('nudge.forgive')}
                    </Button>
                  )}
                </>
              )}
              {iAmTarget && entry.status === 'forgiven' && (
                <Button variant="secondary" onClick={() => void setStatus('active')} disabled={busy}>
                  {t('sheet.restore')}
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
          <p className="text-center text-sm">{t('sheet.didFor', { actor: actor?.display_name ?? '', target: target?.display_name ?? '' })}</p>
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
              <span className="font-semibold">{t('sheet.disputedBy', { name: target?.display_name ?? '' })}</span> “{entry.dispute_note}”{' '}
              <span className="text-muted">{t('sheet.disputedHint')}</span>
            </p>
          )}
          {entry.status === 'forgiven' && <p className="rounded-2xl bg-line px-4 py-3 text-center text-sm">{t('sheet.forgivenNote')}</p>}
          {queued && <p className="rounded-2xl bg-info-soft px-4 py-3 text-sm text-info">{t('sheet.queuedNote')}</p>}
          {entry.note && <p className="text-center text-[15px] italic">“{displayNote(entry.note, t('demo.note'))}”</p>}
          {entry.photo_url && <EntryThumb path={entry.photo_url} className="mx-auto max-h-64 w-auto rounded-2xl" />}

          {disputing && (
            <div className="space-y-2 rounded-2xl border border-line p-3">
              <TextArea label={t('sheet.whyDisagree')} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={MAX_NOTE} placeholder={t('sheet.disputePlaceholder')} autoFocus />
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setDisputing(false)}>
                  <X className="size-4" aria-hidden /> {t('sheet.neverMind')}
                </Button>
                <Button size="sm" variant="primary" disabled={!comment.trim() || busy} onClick={() => void setStatus('disputed', comment.trim())}>
                  {t('sheet.sendDispute')}
                </Button>
              </div>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-2 text-xs text-muted">
            <div>
              <dt className="font-semibold text-ink">{t('sheet.happened')}</dt>
              <dd>{new Date(entry.created_at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">{t('sheet.loggedByLabel')}</dt>
              <dd>{logger?.display_name}</dd>
            </div>
          </dl>
          {!iAmTarget && !iAmLogger && <p className="text-center text-xs text-muted">{t('sheet.onlyTarget', { name: target?.display_name ?? '' })}</p>}
        </div>
      </Sheet>
      {confirmDelete && (
        <Sheet
          open
          onClose={() => setConfirmDelete(false)}
          title={t('sheet.deleteTitle')}
          describedBy="del-msg"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                {t('sheet.keepIt')}
              </Button>
              <Button variant="danger" onClick={() => void remove()} loading={busy}>
                {t('common.delete')}
              </Button>
            </>
          }
        >
          <p id="del-msg" className="text-sm text-muted">
            {t('sheet.deleteMsg')}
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
  const { t } = useT()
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
      setError(t('sheet.notImage'))
      return
    }
    setPhoto(file)
    setPreview(URL.createObjectURL(file))
  }

  const attach = async (entryId: string) => {
    if (!photo || !online) return
    const blob = await downscale(photo)
    const path = await actions.uploadPhoto(entryId, blob)
    if (path) await actions.updateEntry(entryId, { photo_url: path })
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const points = type === 'good' ? amount : -amount
      const label = selected ? `${selected.emoji} ${selected.name}` : null
      if (editing) {
        const ok = await actions.updateEntry(editing.id, { points: editing.points > 0 ? amount : -amount, note: note.trim() || null, category_id: categoryId || null, category_label: label })
        if (!ok) return
        await attach(editing.id)
        onSubmitDone?.(editing)
      } else {
        if (!partner) {
          setError(t('sheet.noPartner'))
          return
        }
        const doer = who === 'me' ? me : partner
        const receiver = who === 'me' ? partner : me
        const entry = await actions.addEntry({ actor_id: doer.id, target_id: receiver.id, category_id: categoryId || null, category_label: label, points, note: note.trim() || null })
        if (!entry) return
        await attach(entry.id)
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
      title={editing ? t('sheet.editTitle') : t('sheet.customTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            {editing ? t('sheet.saveChanges') : t('sheet.addToBoard')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!editing && partner && (
          <div>
            <p className="mb-1.5 text-sm font-semibold">{t('sheet.who')}</p>
            <WhoToggle actorName={partner.display_name} value={who} onChange={setWho} />
          </div>
        )}
        <Select
          label={t('sheet.preset')}
          value={categoryId}
          onChange={(e) => {
            const c = categories.find((x) => x.id === e.target.value)
            setCategoryId(e.target.value)
            if (c) {
              setType(c.type)
              setAmount(Math.abs(c.default_points))
            }
          }}
        >
          <option value="">{t('entry.custom')}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji} {c.name} ({c.type === 'good' ? '+' : ''}
              {c.default_points})
            </option>
          ))}
        </Select>
        <div>
          <p className="mb-1.5 text-sm font-semibold">{t('sheet.goodOrBad')}</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={type === 'good'} disabled={signLocked} onClick={() => setType('good')} className={`min-h-11 rounded-2xl font-semibold ${type === 'good' ? 'bg-good-soft text-good-text ring-2 ring-good' : 'bg-line text-muted'}`}>
              {t('sheet.goodBtn')}
            </button>
            <button type="button" aria-pressed={type === 'bad'} disabled={signLocked} onClick={() => setType('bad')} className={`min-h-11 rounded-2xl font-semibold ${type === 'bad' ? 'bg-bad-soft text-bad-text ring-2 ring-bad' : 'bg-line text-muted'}`}>
              {t('sheet.badBtn')}
            </button>
          </div>
          {signLocked && <p className="mt-1 text-xs text-muted">{t('sheet.signLockedHint')}</p>}
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-sm font-semibold">{t('sheet.points')}</span>
            <span className={`tabular font-display text-2xl ${type === 'good' ? 'text-good-text' : 'text-bad-text'}`} aria-live="polite">
              {type === 'good' ? '+' : '−'}
              {amount}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" aria-label={t('sheet.fewerPoints')} onClick={() => setAmount((a) => Math.max(1, a - 1))} className="px-4 text-xl">
              −
            </Button>
            <input type="range" min={1} max={MAX_POINTS} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label={t('sheet.points')} className="min-h-11 flex-1 accent-[var(--accent)]" />
            <Button variant="secondary" aria-label={t('sheet.morePoints')} onClick={() => setAmount((a) => Math.min(MAX_POINTS, a + 1))} className="px-4 text-xl">
              +
            </Button>
          </div>
        </div>
        <TextArea label={t('sheet.note')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_NOTE} placeholder={t('sheet.notePlaceholder')} />
        <div>
          <span className="mb-1.5 block text-sm font-semibold">{t('sheet.photo')}</span>
          {preview ? (
            <div className="relative inline-block">
              <img src={preview} alt={t('sheet.photoAlt')} className="h-40 rounded-2xl object-cover" />
              <button onClick={() => { setPhoto(null); setPreview(null) }} aria-label={t('sheet.removePhoto')} className="absolute right-2 top-2 rounded-full bg-ink/70 p-1.5 text-bg">
                <X className="size-4" aria-hidden />
              </button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={!online}>
              <Camera className="size-4" aria-hidden /> {online ? t('sheet.addPhoto') : t('sheet.photoOffline')}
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

