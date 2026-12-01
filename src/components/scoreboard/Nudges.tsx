import { HeartHandshake } from 'lucide-react'
import type { Entry, Player, Status } from '../../lib/types'
import { relativeTime } from '../../lib/format'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

/** Gentle nudge after a run of bad deeds: offer a one-tap hug. */
export function BalanceNudge({ onHug, canHug, partnerName }: { onHug: () => void; canHug: boolean; partnerName?: string }) {
  return (
    <Card className="flex items-center gap-3 border border-bad/30 bg-bad-soft/60 shadow-none">
      <div className="text-3xl" aria-hidden>
        🤗
      </div>
      <div className="flex-1">
        <p className="font-semibold">Three bad deeds in a row.</p>
        <p className="text-sm text-muted">A hug fixes more than points do.</p>
      </div>
      <Button variant="good" size="sm" onClick={onHug} disabled={!canHug}>
        Add a hug{partnerName ? ` for ${partnerName}` : ''}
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
  return (
    <div className="space-y-2" aria-label="Waiting for your response">
      {entries.map((e) => (
        <Card key={e.id} className="space-y-2">
          <p className="text-sm">
            <span className="font-semibold">{actor.display_name}</span> logged{' '}
            <span className="font-semibold text-bad-text">
              {e.category_label ?? 'a bad deed'} {e.points}
            </span>{' '}
            about you <span className="text-muted">· {relativeTime(e.created_at)}</span>
          </p>
          {e.note && <p className="text-sm italic text-muted">“{e.note}”</p>}
          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" size="sm" onClick={() => onDismiss(e.id)}>
              Fair ✓
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onStatus(e.id, 'disputed', '')} disabled={!navigator.onLine}>
              Dispute
            </Button>
            <Button variant="good" size="sm" onClick={() => onStatus(e.id, 'forgiven')}>
              Forgive 💛
            </Button>
          </div>
        </Card>
      ))}
    </div>
  )
}

export function PeaceBanner({ by, onResume }: { by: Player | null; onResume: () => void }) {
  return (
    <Card className="mb-4 flex items-center gap-3 border border-info/30 bg-info-soft/70 shadow-none" role="status">
      <HeartHandshake className="size-6 shrink-0 text-info" aria-hidden />
      <div className="flex-1 text-sm">
        <p className="font-semibold">🕊️ Peace treaty in effect</p>
        <p className="text-muted">{by ? `${by.display_name} paused the scoring.` : 'Scoring is paused.'} Talk first, score later.</p>
      </div>
      <Button variant="secondary" size="sm" onClick={onResume}>
        Lift
      </Button>
    </Card>
  )
}

export function OfflineBanner({ offline, stale, pending }: { offline: boolean; stale: boolean; pending: number }) {
  if (offline) {
    return (
      <div role="status" className="mb-4 rounded-2xl bg-info-soft px-4 py-2.5 text-sm font-semibold text-info">
        📶 Offline — {pending > 0 ? `${pending} change${pending === 1 ? '' : 's'} will sync when you're back.` : 'showing your saved scores. New entries sync later.'}
      </div>
    )
  }
  if (stale) {
    return (
      <div role="status" className="mb-4 rounded-2xl bg-info-soft px-4 py-2.5 text-sm text-info">
        Updating…
      </div>
    )
  }
  if (pending > 0) {
    return (
      <div role="status" className="mb-4 rounded-2xl bg-info-soft px-4 py-2.5 text-sm text-info">
        Syncing {pending} change{pending === 1 ? '' : 's'}…
      </div>
    )
  }
  return null
}
