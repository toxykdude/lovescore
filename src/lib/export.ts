// CSV / JSON export of the couple's history (Settings → Data).
import type { Entry, Player } from './types'

const CSV_HEADER = ['date', 'actor', 'target', 'category', 'points', 'status', 'note', 'logged_by', 'dispute_note'] as const

/** RFC 4180: quote when needed, double the quotes inside. */
export function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(entries: Entry[], players: Pick<Player, 'id' | 'display_name'>[]): string {
  const names = Object.fromEntries(players.map((p) => [p.id, p.display_name]))
  const rows = entries
    .slice()
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map((e) =>
      [
        e.created_at,
        names[e.actor_id] ?? e.actor_id,
        names[e.target_id] ?? e.target_id,
        e.category_label ?? '',
        e.points,
        e.status,
        e.note ?? '',
        names[e.logged_by] ?? e.logged_by,
        e.dispute_note ?? '',
      ]
        .map(csvCell)
        .join(','),
    )
  return [CSV_HEADER.join(','), ...rows].join('\r\n')
}

export function exportJson(entries: Entry[], players: Player[], couple: { id: string; season_start: string }): string {
  return JSON.stringify({ app: 'lovescore', version: 1, exported_at: new Date().toISOString(), couple, players, entries }, null, 2)
}

/** Trigger a browser download. */
export function download(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const stamp = (d = new Date()) => d.toISOString().slice(0, 10)
