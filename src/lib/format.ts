// Small formatting helpers shared by every screen. Dates and phrases follow
// the active app language (not the browser's).
import { getLocale, t } from '../i18n/core'

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

/** "Just now", "5m ago", "3h ago", "Yesterday", or a short date. */
export function relativeTime(iso: string, now = new Date()): string {
  const then = new Date(iso)
  const diffMin = Math.round((now.getTime() - then.getTime()) / 60_000)
  if (diffMin < 1) return t('time.justNow')
  if (diffMin < 60) return t('time.minutesAgo', { n: diffMin })
  const diffH = Math.round(diffMin / 60)
  if (diffH < 24 && then.getDate() === now.getDate()) return t('time.hoursAgo', { n: diffH })
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (then.getDate() === yesterday.getDate() && then.getMonth() === yesterday.getMonth()) return t('time.yesterday')
  return then.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })
}

export function shortDate(d: Date): string {
  return d.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })
}

export function weekLabel(start: Date, end: Date): string {
  return `${shortDate(start)} – ${shortDate(end)}`
}

export function fullDateTime(iso: string): string {
  return new Date(iso).toLocaleString(getLocale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function percent(part: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((100 * part) / total)))
}

/** Initials for the avatar fallback (e.g. "Alex Sam" → "AS"). */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}
