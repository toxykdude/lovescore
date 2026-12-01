import type { Entry, Player, Status } from '../../lib/types'
import { relativeTime } from '../../lib/format'
import { DEMO_NOTE } from '../../lib/demo'
import { useT } from '../../i18n'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

/** Demo entries carry a marker note; show it in the user's language. */
export function displayNote(note: string, demoLabel: string): string {
  return note === DEMO_NOTE ? demoLabel : note
}

/** Gentle nudge after a run of bad deeds: offer a one-tap hug. */
export function BalanceNudge({ onHug, canHug, partnerName }: { onHug: () => void; canHug: boolean; partnerName?: string }) {
  const { t } = useT()
  return (
    <Card className="flex items-center gap-3 border border-bad/30 bg-bad-soft/60 shadow-none">
      <div className="text-3xl" aria-hidden>
        🤗
      </div>
      <div className="flex-1">
        <p className="font-semibold">{t('nudge.title')}</p>
        <p className="text-sm text-muted">{t('nudge.body')}</p>
      </div>
      <Button variant="good" size="sm" onClick={onHug} disabled={!canHug}>
        {partnerName ? t('nudge.addHugFor', { name: partnerName }) : t('nudge.addHug')}
      </Button>
    </Card>
  )
}

/** Negative entries my partner logged about me: I can accept, dispute or forgive. */
export function PendingConfirm({
  entries,
  actor,
  onStatus,
  onDismiss,
}: {
  entries: Entry[]
  actor: Player
  onStatus: (id: string, status: Status, comment?: string) => void
  onDismiss: (id: string) => void
}) {
  const { t } = useT()
  return (
    <div className="space-y-2" aria-label={t('nudge.awaitingAria')}>
      {entries.map((e) => (
        <Card key={e.id} className="space-y-2">
          <p className="text-sm">
            <span className="font-semibold">{actor.display_name}</span> {t('nudge.logged')}{' '}
            <span className="font-semibold text-bad-text">
              {e.category_label ?? t('entry.custom')} {e.points}
            </span>{' '}
            {t('nudge.aboutYou')} <span className="text-muted">· {relativeTime(e.created_at)}</span>
          </p>
          {e.note && <p className="text-sm italic text-muted">“{displayNote(e.note, t('demo.note'))}”</p>}
          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" size="sm" onClick={() => onDismiss(e.id)}>
              {t('nudge.fair')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onStatus(e.id, 'disputed', '')} disabled={!navigator.onLine}>
              {t('nudge.dispute')}
            </Button>
            <Button variant="good" size="sm" onClick={() => onStatus(e.id, 'forgiven')}>
              {t('nudge.forgive')}
            </Button>
          </div>
        </Card>
      ))}
    </div>
  )
}

export function OfflineBanner({ offline, stale, pending }: { offline: boolean; stale: boolean; pending: number }) {
  const { t, tc } = useT()
  if (offline) {
    return (
      <div role="status" className="mb-4 rounded-2xl bg-info-soft px-4 py-2.5 text-sm font-semibold text-info">
        {pending > 0 ? tc('nudge.offlineChanges', pending) : t('nudge.offlineSaved')}
      </div>
    )
  }
  if (stale) {
    return (
      <div role="status" className="mb-4 rounded-2xl bg-info-soft px-4 py-2.5 text-sm text-info">
        {t('nudge.updating')}
      </div>
    )
  }
  if (pending > 0) {
    return (
      <div role="status" className="mb-4 rounded-2xl bg-info-soft px-4 py-2.5 text-sm text-info">
        {tc('nudge.syncing', pending)}
      </div>
    )
  }
  return null
}
