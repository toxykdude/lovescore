// Turns audit rows into human sentences for the History screen.
import type { AuditRow, Category, Player } from './types'
import { signed } from './format'

type Row = Record<string, unknown>
const asRow = (v: unknown): Row => (v && typeof v === 'object' ? (v as Row) : {})
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export interface AuditDescription {
  who: string
  text: string
  /** Short label of what changed, for the chip. */
  kind: 'log' | 'edit' | 'status' | 'delete' | 'room' | 'preset' | 'reward' | 'profile'
}

export function describeAudit(row: AuditRow, players: Pick<Player, 'id' | 'display_name'>[], categories: Pick<Category, 'id' | 'name' | 'emoji'>[]): AuditDescription {
  const name = (id: unknown) => players.find((p) => p.id === id)?.display_name ?? (typeof id === 'string' ? 'Someone' : 'System')
  const who = name(row.by_user)
  const old = asRow(row.detail.old)
  const next = asRow(row.detail.new)
  const label = (r: Row) => {
    const l = str(r.category_label)
    if (l) return l.replace(/^\S+\s+/, '')
    const cat = categories.find((c) => c.id === r.category_id)
    return cat ? cat.name : 'a custom entry'
  }
  const pts = (r: Row) => (typeof r.points === 'number' ? signed(r.points) : '')

  if (row.table_name === 'entries') {
    const subject = `${label(next ?? old)} ${pts(next ?? old)}`
    const target = name(next.target_id ?? old.target_id)
    if (row.action === 'insert') return { who, kind: 'log', text: `logged ${subject}${target ? ` for ${target}` : ''}` }
    if (row.action === 'delete') return { who, kind: 'delete', text: `deleted ${label(old)} ${pts(old)}` }
    if (next.status !== old.status) {
      if (next.status === 'disputed') return { who, kind: 'status', text: `disputed ${subject}: “${str(next.dispute_note)}”` }
      if (next.status === 'forgiven') return { who, kind: 'status', text: `forgave ${subject}` }
      return { who, kind: 'status', text: `accepted ${subject}` }
    }
    if (next.points !== old.points) return { who, kind: 'edit', text: `changed ${label(old)} from ${pts(old)} to ${pts(next)}` }
    return { who, kind: 'edit', text: `edited ${label(old)}` }
  }
  if (row.table_name === 'categories') {
    const cat = (r: Row) => `${str(r.emoji)} ${str(r.name)}`.trim()
    if (row.action === 'insert') return { who, kind: 'preset', text: `added preset ${cat(next)}` }
    if (row.action === 'delete') return { who, kind: 'preset', text: `removed preset ${cat(old)}` }
    return { who, kind: 'preset', text: `edited preset ${cat(next)}` }
  }
  if (row.table_name === 'rewards') {
    if (row.action === 'insert') return { who, kind: 'reward', text: `added reward “${str(next.title)}”` }
    if (row.action === 'delete') return { who, kind: 'reward', text: `removed reward “${str(old.title)}”` }
    if (next.claimed_by && !old.claimed_by) return { who, kind: 'reward', text: `claimed “${str(next.title)}” 🎉` }
    if (!next.claimed_by && old.claimed_by) return { who, kind: 'reward', text: `un-claimed “${str(next.title)}”` }
    return { who, kind: 'reward', text: `edited reward “${str(next.title)}”` }
  }
  if (row.table_name === 'couples') {
    if (row.action === 'insert') return { who, kind: 'room', text: 'created the room' }
    if (next.frozen === true && old.frozen !== true) return { who, kind: 'room', text: 'called a peace treaty 🕊️' }
    if (next.frozen === false && old.frozen === true) return { who, kind: 'room', text: 'lifted the peace treaty' }
    if (str(next.season_start) !== str(old.season_start)) return { who, kind: 'room', text: 'started a new season' }
    return { who, kind: 'room', text: 'updated the room' }
  }
  if (row.table_name === 'users') {
    if (row.action === 'insert') return { who, kind: 'profile', text: `joined as ${str(next.display_name)}` }
    return { who, kind: 'profile', text: `updated their profile (${str(next.display_name)})` }
  }
  return { who, kind: 'edit', text: `${row.action} ${row.table_name}` }
}
