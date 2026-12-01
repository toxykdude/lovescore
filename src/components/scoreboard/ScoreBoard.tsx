import { Trophy } from 'lucide-react'
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber'
import { kindnessLabel, kindnessRatio, lead, statusLine, streak } from '../../lib/scoring'
import type { Entry, Player } from '../../lib/types'
import { Avatar } from '../ui/Avatar'
import { Card } from '../ui/Card'

function PlayerScore({ player, points, entries, leading }: { player: Player; points: number; entries: Entry[]; leading: boolean }) {
  const shown = useAnimatedNumber(points)
  const dayStreak = streak(entries, player.id)
  const ratio = kindnessRatio(entries, player.id)
  return (
    <Card data-testid={`score-${player.id}`} className="relative overflow-hidden text-center" style={{ borderTop: `5px solid ${player.color}` }}>
      {leading && (
        <span role="img" aria-label="In the lead" className="absolute right-3 top-3 flex size-7 items-center justify-center rounded-full bg-accent-soft text-accent">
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
        <span className="rounded-pill bg-line px-2.5 py-1" aria-label={`${dayStreak} day streak`}>
          🔥 {dayStreak}d streak
        </span>
        <span className={`rounded-pill px-2.5 py-1 ${ratio === null ? 'bg-line text-muted' : 'bg-good-soft text-good-text'}`}>
          💗 {ratio === null ? '–' : `${ratio}%`} kind
        </span>
      </div>
      <p className="mt-1.5 text-xs text-muted">{kindnessLabel(ratio)}</p>
    </Card>
  )
}

export function ScoreBoard({ players, entries, totals, range }: { players: Player[]; entries: Entry[]; totals: Record<string, number>; range: string }) {
  const { leaderId, margin } = lead(totals)
  const [a, b] = players
  const share = a && b ? Math.abs(totals[a.id]!) + Math.abs(totals[b.id]!) : 0
  const aPct = a ? (share === 0 ? 50 : (100 * Math.abs(totals[a.id]!)) / share) : 0
  return (
    <section aria-label="Scoreboard" className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {players.map((p) => (
          <PlayerScore key={p.id} player={p} points={totals[p.id] ?? 0} entries={entries} leading={leaderId === p.id} />
        ))}
      </div>
      {a && b && (
        <div
          className="flex h-2.5 overflow-hidden rounded-pill bg-line"
          role="img"
          aria-label={`${a.display_name} and ${b.display_name} share of points this ${range}`}
        >
          <div style={{ width: `${aPct}%`, background: a.color }} className="transition-[width] duration-500" />
          <div style={{ width: `${100 - aPct}%`, background: b.color }} className="transition-[width] duration-500" />
        </div>
      )}
      <p data-testid="status-line" className="text-center font-display text-lg" aria-live="polite">
        {statusLine(totals, players)}
        {leaderId && margin > 0 && <span className="sr-only">Lead margin {margin} points</span>}
      </p>
    </section>
  )
}
