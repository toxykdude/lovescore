// Turns audit rows into human sentences for the History screen. Called during
// render, so it always speaks the active language.
import type { AuditRow, Category, Player } from './types'
import { t, type MessageKey } from '../i18n/core'
import { signed } from './format'

type Row = Record<string, unknown>
const asRow = (v: unknown): Row => (v && typeof v === 'object' ? (v as Row) : {})
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export type AuditKind = 'log' | 'status' | 'edit' | 'delete' | 'room' | 'preset' | 'reward' | 'profile'

export interface AuditDescription {
  who: string
  text: string
  /** Short label of what changed, for the chip. */
  kind: AuditKind
}

export function describeAudit(row: AuditRow, players: Pick<Player, 'id' | 'display_name'>[], categories: Pick<Category, 'id' | 'name'>[]): AuditDescription {
  const name = (id: unknown) => players.find((p) => p.id === id)?.display_name ?? (typeof id === 'string' ? t('entry.someone') : t('audit.system'))
  const who = name(row.by_user)
  const old = asRow(row.detail.old)
  const next = asRow(row.detail.new)
  const subject = (r: Row) => `${label(r)} ${pts(r)}`
  const label = (r: Row) => {
    const l = str(r.category_label)
    if (l) return l.replace(/^\S+\s+/, '')
    const cat = categories.find((c) => c.id === r.category_id)
    return cat ? cat.name : t('audit.custom')
  }
  const pts = (r: Row) => (typeof r.points === 'number' ? signed(r.points) : '')

  if (row.table_name === 'entries') {
    if (row.action === 'insert') return { who, kind: 'log', text: t('audit.logged', { deed: subject(next), target: name(next.target_id) }) }
    if (row.action === 'delete') return { who, kind: 'delete', text: t('audit.deleted', { deed: label(old), points: pts(old) }) }
    if (next.status !== old.status) {
      if (next.status === 'disputed') return { who, kind: 'status', text: t('audit.disputed', { deed: subject(next), note: str(next.dispute_note) }) }
      if (next.status === 'forgiven') return { who, kind: 'status', text: t('audit.forgave', { deed: subject(next) }) }
      return { who, kind: 'status', text: t('audit.accepted', { deed: subject(next) }) }
    }
    if (next.points !== old.points) return { who, kind: 'edit', text: t('audit.pointsChanged', { deed: label(old), from: pts(old), to: pts(next) }) }
    return { who, kind: 'edit', text: t('audit.edited', { deed: label(old) }) }
  }
  if (row.table_name === 'categories') {
    const cat = (r: Row) => `${str(r.emoji)} ${str(r.name)}`.trim()
    if (row.action === 'insert') return { who, kind: 'preset', text: t('audit.addedPreset', { name: cat(next) }) }
    if (row.action === 'delete') return { who, kind: 'preset', text: t('audit.removedPreset', { name: cat(old) }) }
    return { who, kind: 'preset', text: t('audit.editedPreset', { name: cat(next) }) }
  }
  if (row.table_name === 'rewards') {
    if (row.action === 'insert') return { who, kind: 'reward', text: t('audit.addedReward', { title: str(next.title) }) }
    if (row.action === 'delete') return { who, kind: 'reward', text: t('audit.removedReward', { title: str(old.title) }) }
    if (next.claimed_by && !old.claimed_by) return { who, kind: 'reward', text: t('audit.claimed', { title: str(next.title) }) }
    if (!next.claimed_by && old.claimed_by) return { who, kind: 'reward', text: t('audit.unclaimed', { title: str(next.title) }) }
    return { who, kind: 'reward', text: t('audit.editedReward', { title: str(next.title) }) }
  }
  if (row.table_name === 'couples') {
    if (row.action === 'insert') return { who, kind: 'room', text: t('audit.createdRoom') }
    if (next.frozen === true && old.frozen !== true) return { who, kind: 'room', text: t('audit.peaceOn') }
    if (next.frozen === false && old.frozen === true) return { who, kind: 'room', text: t('audit.peaceOff') }
    if (str(next.season_start) !== str(old.season_start)) return { who, kind: 'room', text: t('audit.newSeason') }
    return { who, kind: 'room', text: t('audit.updatedRoom') }
  }
  if (row.table_name === 'users') {
    if (row.action === 'insert') return { who, kind: 'profile', text: t('audit.joined', { name: str(next.display_name) }) }
    return { who, kind: 'profile', text: t('audit.profile', { name: str(next.display_name) }) }
  }
  return { who, kind: 'edit', text: t('audit.generic', { action: row.action, table: row.table_name }) }
}

export const auditKindKey = (kind: AuditKind): MessageKey => `audit.kind.${kind}` as MessageKey
