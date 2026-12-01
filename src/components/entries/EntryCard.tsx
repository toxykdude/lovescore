import { memo, useEffect, useState } from 'react'
import { CloudOff, CloudUpload } from 'lucide-react'
import type { Entry, Player } from '../../lib/types'
import { relativeTime, signed } from '../../lib/format'
import { useT } from '../../i18n'
import { Avatar } from '../ui/Avatar'
import { Chip } from '../ui/Chip'
import { useRoom } from '../../state/RoomProvider'
import { displayNote } from '../scoreboard/Nudges'

export const playerById = (players: Player[], id: string) => players.find((p) => p.id === id)

/** Badge for entries that are not (or not yet) counted. */
export function StatusChip({ entry, queued }: { entry: Entry; queued: boolean }) {
  const { t } = useT()
  if (queued) {
    return (
      <Chip tone="info">
        <CloudUpload className="size-3" aria-hidden /> {t('entry.syncing')}
      </Chip>
    )
  }
  if (entry.status === 'disputed') {
    return (
      <Chip tone="bad">
        <CloudOff className="size-3" aria-hidden /> {t('entry.disputed')}
      </Chip>
    )
  }
  if (entry.status === 'forgiven') return <Chip tone="neutral">{t('entry.forgiven')}</Chip>
  return null
}

/** Resolves a stored photo path to a displayable URL (signed URL or local blob). */
export function usePhotoUrl(path: string | null): string | null {
  const { repo } = useRoom()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    if (!path) {
      setUrl(null)
      return
    }
    void repo?.photoUrl(path).then((u) => alive && setUrl(u))
    return () => {
      alive = false
    }
  }, [path, repo])
  return url
}

export function EntryThumb({ path, className = 'size-12' }: { path: string; className?: string }) {
  const url = usePhotoUrl(path)
  if (!url) return null
  return <img src={url} alt="" className={`${className} shrink-0 rounded-xl object-cover`} loading="lazy" />
}

export const EntryCard = memo(function EntryCard({ entry, players, queued, onOpen }: { entry: Entry; players: Player[]; queued: boolean; onOpen: () => void }) {
  const { t } = useT()
  const actor = playerById(players, entry.actor_id)
  const logger = playerById(players, entry.logged_by)
  const good = entry.points > 0
  const counts = entry.status === 'active' && !queued
  const label = entry.category_label ?? t('entry.custom')
  return (
    <button
      onClick={onOpen}
      className={`flex w-full items-start gap-3 rounded-2xl border border-line/70 bg-card p-3 text-left shadow-card transition-colors hover:border-line active:scale-[0.99] ${counts ? '' : 'border-dashed'}`}
    >
      {actor && <Avatar player={actor} size="sm" />}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[15px] font-semibold">
            <span className="text-muted">{actor?.display_name ?? t('entry.someone')}</span> <span className="font-normal">{label}</span>
          </span>
          <span className={`tabular shrink-0 font-display text-lg ${good ? 'text-good-text' : 'text-bad-text'} ${counts ? '' : 'line-through'}`}>{signed(entry.points)}</span>
        </span>
        {entry.note && <span className="mt-0.5 line-clamp-2 block text-sm text-muted">“{displayNote(entry.note, t('demo.note'))}”</span>}
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>{relativeTime(entry.created_at)}</span>
          {logger && logger.id !== entry.actor_id && <span>· {t('entry.loggedBy', { name: logger.display_name })}</span>}
          <StatusChip entry={entry} queued={queued} />
        </span>
      </span>
      {entry.photo_url && <EntryThumb path={entry.photo_url} />}
    </button>
  )
})
