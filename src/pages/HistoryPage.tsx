import { useEffect, useState } from 'react'
import { useRoom } from '../state/RoomProvider'
import { useT } from '../i18n'
import { PageHeader } from '../components/layout/AppShell'
import { Card } from '../components/ui/Card'
import { Chip } from '../components/ui/Chip'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { Avatar } from '../components/ui/Avatar'
import { auditKindKey, describeAudit } from '../lib/audit'
import { relativeTime } from '../lib/format'
import type { AuditRow } from '../lib/types'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

const kindTone = { log: 'good', status: 'accent', edit: 'info', delete: 'bad', room: 'accent', preset: 'info', reward: 'info', profile: 'neutral' } as const

/** Every insert, edit and delete, for both partners. Nothing is silent. */
export function HistoryPage() {
  const { t } = useT()
  useDocumentTitle(t('history.docTitle'))
  const { room, actions } = useRoom()
  const [rows, setRows] = useState<AuditRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    actions
      .loadAudit()
      .then((r) => alive && setRows(r))
      .catch(() => alive && setError(t('history.loadError')))
    return () => {
      alive = false
    }
    // Reload when the data changes; language changes re-render with the new `t`.
  }, [actions, room?.entries.length, t])

  return (
    <>
      <PageHeader title={t('history.title')} emoji="🧾" subtitle={t('history.subtitle')} />
      {error && (
        <Card role="alert">{error}</Card>
      )}
      {!rows && !error && (
        <div className="space-y-2" aria-busy="true" aria-label={t('history.loading')}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      )}
      {rows && room && rows.length === 0 && <EmptyState icon="🕊️" title={t('history.emptyTitle')}>{t('history.emptyBody')}</EmptyState>}
      {rows && room && (
        <ol className="space-y-2" aria-label={t('history.listAria')}>
          {rows.map((r) => {
            const d = describeAudit(r, room.players, room.categories)
            const who = room.players.find((p) => p.id === r.by_user)
            return (
              <li key={r.id}>
                <Card className="flex items-start gap-3 py-3">
                  {who ? <Avatar player={who} size="sm" /> : <span className="flex size-8 items-center justify-center rounded-full bg-line text-sm" aria-hidden>⚙️</span>}
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-snug">
                      <span className="font-semibold">{d.who}</span> {d.text}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">{relativeTime(r.at)}</p>
                  </div>
                  <Chip tone={kindTone[d.kind]}>{t(auditKindKey(d.kind))}</Chip>
                </Card>
              </li>
            )
          })}
        </ol>
      )}
    </>
  )
}
