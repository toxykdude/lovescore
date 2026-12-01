import { useState } from 'react'
import { useRoom } from '../state/RoomProvider'
import { PageHeader } from '../components/layout/AppShell'
import { Card } from '../components/ui/Card'
import { RangeToggle } from '../components/scoreboard/RangeToggle'
import { CategoryBars, KindnessDonut, PointsChart } from '../components/charts/Charts'
import { rangeStart, kindnessRatio } from '../lib/scoring'
import type { Range } from '../lib/types'
import { mergePending } from './HomePage'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function StatsPage() {
  useDocumentTitle('Charts')
  const { room, pending } = useRoom()
  const [range, setRange] = useState<Range>('month')
  if (!room) return null
  const entries = mergePending(room.entries, pending)
  const from = rangeStart(range, room.couple.season_start)
  const active = entries.filter((e) => e.status === 'active' && new Date(e.created_at) >= from)
  const good = active.filter((e) => e.points > 0).reduce((s, e) => s + e.points, 0)
  const bad = active.filter((e) => e.points < 0).reduce((s, e) => s - e.points, 0)

  return (
    <>
      <PageHeader title="Charts" emoji="📈" subtitle="Points over time and where they come from." />
      <div className="space-y-3">
        <RangeToggle value={range} onChange={setRange} />
        <Card>
          <h2 className="mb-2 font-display text-lg">Points over time</h2>
          <PointsChart entries={entries} players={room.players} from={from} />
        </Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Card>
            <h2 className="mb-1 font-display text-lg">Kindness ratio</h2>
            <KindnessDonut good={good} bad={bad} label="kind" center={good + bad === 0 ? '–' : `${Math.round((100 * good) / (good + bad))}%`} caption="share of points that were kind" />
          </Card>
          <Card>
            <h2 className="mb-1 font-display text-lg">By person</h2>
            <ul className="space-y-3">
              {room.players.map((p) => {
                const r = kindnessRatio(active, p.id)
                return (
                  <li key={p.id}>
                    <div className="mb-1 flex justify-between text-sm font-semibold">
                      <span>{p.avatar} {p.display_name}</span>
                      <span className="tabular">{r === null ? '–' : `${r}%`}</span>
                    </div>
                    <div role="progressbar" aria-label={`${p.display_name} kindness ratio`} aria-valuenow={r ?? 0} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-pill bg-line">
                      <div className="h-full rounded-pill bg-good transition-[width] duration-500" style={{ width: `${r ?? 0}%`, background: p.color }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </Card>
        </div>
        <Card>
          <h2 className="mb-3 font-display text-lg">Where the points come from</h2>
          <CategoryBars entries={entries} categories={room.categories} from={from} />
        </Card>
      </div>
    </>
  )
}
