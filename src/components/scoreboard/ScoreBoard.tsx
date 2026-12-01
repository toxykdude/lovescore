import { Trophy } from 'lucide-react'
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber'
import { kindnessLabel, kindnessRatio, lead, statusLine, streak } from '../../lib/scoring'
import type { Entry, Player } from '../../lib/types'
import { useT } from '../../i18n'
import { Avatar } from '../ui/Avatar'
import { Card } from '../ui/Card'

function PlayerScore({ player, points, entries, leading }: { player: Player; points: number; entries: Entry[]; leading: boolean }) {
  const shown = useAnimatedNumber(points)
  const dayStreak = streak(entries, player.id)
  const ratio = kindnessRatio(entries, player.id)
  const { t, tc } = useT()
  return (
    <Card data-testid={`score-${player.id}`} className="relative overflow-hidden text-center" style={{ borderTop: `5px solid ${player.color}` }}>
      {leading && (
        <span role="img" aria-label={t('score.inTheLead')} className="absolute right-3 top-3 flex size-7 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Trophy className="size-4" aria-hidden />
        </span>
      )}
      <div className="mx-auto w-fit">
        <Avatar player={player} size="lg" />
      </div>
      <div className="mt-2 truncate font-semibold">{player.display_name}</div>
      <div className="tabular mt-1 font-display text-[56px] leading-none tracking-tight" aria-hidden>
        <span className={shown < 0 ? 'text-bad-text' : ''}>{shown > 0 ? `+${shown}` : shown}</span>
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-xs font-semibold">
        <span className="rounded-pill bg-line px-2.5 py-1">
          <span aria-hidden>{t('score.streakShort', { n: dayStreak })}</span>
          <span className="sr-only">{tc('score.streakAria', dayStreak, { n: dayStreak })}</span>
        </span>
        <span className={`rounded-pill px-2.5 py-1 ${ratio === null ? 'bg-line text-muted' : 'bg-good-soft text-good-text'}`}>{t('score.kindShort', { n: ratio ?? '–' })}</span>
      </div>
      <p className="mt-1.5 text-xs text-muted">{kindnessLabel(ratio)}</p>
    </Card>
  )
}

export function ScoreBoard({ players, entries, totals }: { players: Player[]; entries: Entry[]; totals: Record<string, number> }) {
  const { t } = useT()
  const { leaderId, margin } = lead(totals)
  const [a, b] = players
  const share = a && b ? Math.abs(totals[a.id]!) + Math.abs(totals[b.id]!) : 0
  const aPct = a ? (share === 0 ? 50 : (100 * Math.abs(totals[a.id]!)) / share) : 0
  return (
    <section aria-label={t('home.scoreboardAria')} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {players.map((p) => (
          <PlayerScore key={p.id} player={p} points={totals[p.id] ?? 0} entries={entries} leading={leaderId === p.id} />
        ))}
      </div>
      {a && b && (
        <div className="flex h-2.5 overflow-hidden rounded-pill bg-line" role="img" aria-label={t('score.shareAria', { a: a.display_name, b: b.display_name })}>
          <div style={{ width: `${aPct}%`, background: a.color }} className="transition-[width] duration-500" />
          <div style={{ width: `${100 - aPct}%`, background: b.color }} className="transition-[width] duration-500" />
        </div>
      )}
      <p data-testid="status-line" className="text-center font-display text-lg" aria-live="polite">
        {statusLine(totals, players)}
        {leaderId && margin > 0 && <span className="sr-only">{t('status.leadAria', { margin })}</span>}
      </p>
    </section>
  )
}
