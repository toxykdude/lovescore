import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Share2, TrendingUp } from 'lucide-react'
import { useRoom } from '../state/RoomProvider'
import { useToast } from '../state/ToastProvider'
import { useT } from '../i18n'
import { PageHeader } from '../components/layout/AppShell'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Chip } from '../components/ui/Chip'
import { Avatar } from '../components/ui/Avatar'
import { KindnessDonut } from '../components/charts/Charts'
import { kindnessLabel, recapText, weeklyRecap } from '../lib/scoring'
import { signed, weekLabel } from '../lib/format'
import { shareText } from '../lib/share'
import { mergePending } from './HomePage'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function RecapPage() {
  const { t, tc, tm } = useT()
  useDocumentTitle(t('recap.docTitle'))
  const { room, pending } = useRoom()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const entries = useMemo(() => (room ? mergePending(room.entries, pending) : []), [room, pending])
  const recap = useMemo(() => (room ? weeklyRecap(entries, room.players) : null), [entries, room])
  if (!room || !recap) return null
  const players = room.players
  const good = entries.filter((e) => e.status === 'active' && e.points > 0 && new Date(e.created_at) >= recap.weekStart).reduce((s, e) => s + e.points, 0)
  const bad = entries.filter((e) => e.status === 'active' && e.points < 0 && new Date(e.created_at) >= recap.weekStart).reduce((s, e) => s - e.points, 0)

  const share = async () => {
    setBusy(true)
    const result = await shareText({ title: 'LoveScore', text: recapText(recap, players) })
    setBusy(false)
    toast.show(result === 'shared' ? t('recap.sharedToast') : result === 'copied' ? t('recap.copiedToast') : t('recap.shareFailed'), result === 'failed' ? 'bad' : 'good')
  }

  return (
    <>
      <PageHeader
        title={t('recap.title')}
        emoji="💌"
        subtitle={weekLabel(recap.weekStart, recap.weekEnd)}
        right={
          <Button size="sm" variant="secondary" onClick={() => void share()} loading={busy}>
            <Share2 className="size-4" aria-hidden /> {t('recap.share')}
          </Button>
        }
      />
      <div className="space-y-3">
        <Card className="border border-accent/20 bg-accent-soft/40 shadow-none">
          <p className="font-display text-xl leading-snug">{tm(recap.headline)}</p>
          <p className="mt-1 text-sm text-muted">
            {tc('recap.deeds', recap.goodCount)} {t('recap.and')} {t('recap.talk', { bad: recap.badCount })}
          </p>
        </Card>

        {recap.topGoodDeed && (
          <Card>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t('recap.topGoodDeed')}</p>
            <div className="mt-2 flex items-center gap-3">
              <Avatar player={recap.topGoodDeed.player} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{recap.topGoodDeed.entry.category_label ?? t('entry.custom')}</p>
                <p className="text-sm text-muted">{t('recap.by', { name: recap.topGoodDeed.player.display_name })}</p>
              </div>
              <span className="tabular font-display text-2xl text-good-text">{signed(recap.topGoodDeed.entry.points)}</span>
            </div>
          </Card>
        )}

        {recap.mostImproved && (
          <Card className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-full bg-good-soft text-good-text">
              <TrendingUp className="size-5" aria-hidden />
            </span>
            <div className="flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t('recap.mostImproved')}</p>
              <p className="font-semibold">{recap.mostImproved.player.display_name}</p>
            </div>
            <Chip tone="good">{t('recap.kindnessDelta', { delta: recap.mostImproved.delta })}</Chip>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3">
          {players.map((p) => (
            <Card key={p.id} className="text-center">
              <div className="mx-auto w-fit">
                <Avatar player={p} />
              </div>
              <p className="mt-1 truncate font-semibold">{p.display_name}</p>
              <p className="tabular font-display text-3xl">{signed(recap.totals[p.id] ?? 0)}</p>
              <p className="mt-1 text-xs text-muted">{t('recap.thisWeek')}</p>
              <Chip tone={recap.streaks[p.id]! > 0 ? 'accent' : 'neutral'} className="mt-2">
                {t('recap.streak', { n: recap.streaks[p.id] ?? 0 })}
              </Chip>
            </Card>
          ))}
        </div>

        <Card>
          <KindnessDonut good={good} bad={bad} label={t('recap.kindnessShort')} center={recap.kindness === null ? '–' : `${recap.kindness}%`} caption={kindnessLabel(recap.kindness)} />
        </Card>

        <Link to="/stats" className="block rounded-card bg-card py-3 text-center text-sm font-semibold text-muted shadow-card hover:text-ink">
          {t('recap.seeOverTime')}
        </Link>
      </div>
    </>
  )
}
