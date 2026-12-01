import { useId, useState } from 'react'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Category, Entry, Player } from '../../lib/types'
import { categoryBreakdown, pointsSeries, type SeriesPoint } from '../../lib/scoring'
import { signed } from '../../lib/format'
import { useT } from '../../i18n'

const useColors = () => ({
  grid: 'var(--line)',
  text: 'var(--muted)',
})

/** Running totals per player over the selected range. */
export function PointsChart({ entries, players, from }: { entries: Entry[]; players: Player[]; from: Date }) {
  const { t } = useT()
  const data = pointsSeries(entries, players.map((p) => p.id), from)
  const c = useColors()
  const gradientId = useId()
  const label = t('stats.chartAria', { summary: players.map((p) => t('stats.chartSummary', { name: p.display_name, points: data[data.length - 1]?.[p.id] ?? 0 })).join(', ') })
  return (
    <figure className="m-0">
      <div role="img" aria-label={label} className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
            <defs>
              {players.map((p, i) => (
                <linearGradient key={p.id} id={`${gradientId}-${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={p.color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={p.color} stopOpacity={0.02} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke={c.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: c.text, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={{ fill: c.text, fontSize: 11 }} tickLine={false} axisLine={false} width={48} />
            <Tooltip content={<ChartTooltip players={players} />} />
            {players.map((p, i) => (
              <Area key={p.id} type="monotone" dataKey={p.id} stroke={p.color} strokeWidth={2.5} fill={`url(#${gradientId}-${i})`} dot={false} activeDot={{ r: 5, strokeWidth: 0 }} isAnimationActive={false} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-3 text-xs font-semibold text-muted">
        {players.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: p.color }} aria-hidden />
            {p.display_name}
          </span>
        ))}
      </figcaption>
      <DataTable data={data} players={players} />
    </figure>
  )
}

function ChartTooltip({ active, payload, players }: { active?: boolean; payload?: Array<{ dataKey: string; value: number }>; players: Player[] }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2 text-xs shadow-card">
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 font-semibold">
          <span className="size-2 rounded-full" style={{ background: players.find((x) => x.id === p.dataKey)?.color }} aria-hidden />
          {players.find((x) => x.id === p.dataKey)?.display_name}: <span className="tabular">{signed(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

/** Screen-reader and keyboard users get the same data as a table. */
function DataTable({ data, players }: { data: SeriesPoint[]; players: Player[] }) {
  const { t } = useT()
  const sample = data.length > 14 ? data.filter((_, i) => i % Math.ceil(data.length / 14) === 0 || i === data.length - 1) : data
  return (
    <details className="mt-2 text-sm text-muted">
      <summary className="cursor-pointer text-xs font-semibold">{t('stats.viewTable')}</summary>
      <table className="mt-2 w-full text-xs">
        <caption className="sr-only">{t('stats.tableCaption')}</caption>
        <thead>
          <tr>
            <th scope="col" className="py-1 text-left font-semibold">{t('stats.day')}</th>
            {players.map((p) => (
              <th key={p.id} scope="col" className="py-1 text-right font-semibold">{p.display_name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sample.map((row) => (
            <tr key={row.day}>
              <th scope="row" className="py-0.5 text-left font-normal">{row.label}</th>
              {players.map((p) => (
                <td key={p.id} className="tabular py-0.5 text-right">{signed(row[p.id] as number)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

/** Donut showing the share of kind points. */
export function KindnessDonut({ good, bad, label, center, caption }: { good: number; bad: number; label: string; center: string; caption: string }) {
  const total = good + bad
  const data = total === 0 ? [{ name: 'none', value: 1 }] : [
    { name: 'kind', value: good },
    { name: 'not kind', value: bad },
  ]
  const colors = total === 0 ? ['var(--line)'] : ['var(--good)', 'var(--bad)']
  return (
    <figure className="m-0 text-center" role="img" aria-label={`${label}: ${caption}`}>
      <div className="mx-auto h-40 w-40">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" innerRadius={52} outerRadius={76} startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false}>
              {data.map((d, i) => (
                <Cell key={d.name} fill={colors[i]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="-mt-[6.2rem] pointer-events-none relative">
        <div className="font-display text-3xl">{center}</div>
        <div className="text-xs font-semibold text-muted">{label}</div>
      </div>
      <figcaption className="mt-10 text-xs text-muted">{caption}</figcaption>
    </figure>
  )
}

/** Points per category as horizontal bars (no library needed, crisp and accessible). */
export function CategoryBars({ entries, categories, from }: { entries: Entry[]; categories: Category[]; from: Date }) {
  const stats = categoryBreakdown(entries, categories, from)
  const { t } = useT()
  const [scope, setScope] = useState<'all' | 'good' | 'bad'>('all')
  const visible = stats.filter((s) => scope === 'all' || s.type === scope)
  const max = Math.max(1, ...visible.map((s) => Math.abs(s.points)))
  return (
    <div>
      <div role="radiogroup" aria-label={t('stats.show')} className="mb-3 flex gap-1.5 text-xs font-semibold">
        {(['all', 'good', 'bad'] as const).map((s) => (
          <button key={s} role="radio" aria-checked={scope === s} onClick={() => setScope(s)} className={`rounded-pill px-3 py-1 ${scope === s ? 'bg-ink text-bg' : 'bg-line text-muted'}`}>
            {s === 'all' ? t('stats.all') : s === 'good' ? t('stats.good') : t('stats.bad')}
          </button>
        ))}
      </div>
      {visible.length === 0 && <p className="py-6 text-center text-sm text-muted">{t('stats.emptyRange')}</p>}
      <ul className="space-y-2.5">
        {visible.map((s) => {
          const pct = (100 * Math.abs(s.points)) / max
          return (
            <li key={s.id ?? s.label} className="text-sm">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">
                  <span aria-hidden>{s.emoji}</span> {s.label}
                  <span className="ml-1.5 text-xs text-muted">
                    ×{s.count}
                  </span>
                </span>
                <span className={`tabular shrink-0 font-semibold ${s.points > 0 ? 'text-good-text' : 'text-bad-text'}`}>{signed(s.points)}</span>
              </div>
              <div role="progressbar" aria-label={t('stats.categoryAria', { label: s.label, points: signed(s.points) })} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-pill bg-line">
                <div className={`h-full rounded-pill transition-[width] duration-500 ${s.points > 0 ? 'bg-good' : 'bg-bad'}`} style={{ width: `${pct}%` }} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
