import { afterEach, describe, expect, it } from 'vitest'
import { getLocale, setLocale, t, tc } from './i18n'
import { en } from './i18n/en'
import { es } from './i18n/es'
import { relativeTime } from './lib/format'
import { friendlyMessage } from './lib/repo/errors'
import { defaultPresets } from './lib/demo'
import { tm } from './i18n'

afterEach(() => setLocale('en'))

describe('i18n', () => {
  it('starts in English (test browser) and switches to Spanish and back', () => {
    expect(getLocale()).toBe('en')
    expect(t('nav.home')).toBe('Home')
    setLocale('es')
    expect(getLocale()).toBe('es')
    expect(t('nav.home')).toBe('Inicio')
    expect(document.documentElement.lang).toBe('es')
    expect(localStorage.getItem('lovescore.locale')).toBe('es')
    setLocale('en')
    expect(t('nav.home')).toBe('Home')
  })

  it('interpolates parameters and leaves unknown ones alone', () => {
    expect(t('status.winning', { name: 'Ana', margin: 12 })).toBe('Ana is winning by 12 💪')
    expect(t('status.winning', { name: 'Ana' })).toBe('Ana is winning by {margin} 💪')
  })

  it('picks one/other plurals in both languages', () => {
    expect(tc('feed.subtitle', 1, { good: 1 })).toBe('1 entry · 1 kind')
    expect(tc('feed.subtitle', 3, { good: 2 })).toBe('3 entries · 2 kind')
    setLocale('es')
    expect(tc('feed.subtitle', 1, { good: 1 })).toBe('1 registro · 1 bueno')
    expect(tc('feed.subtitle', 3, { good: 2 })).toBe('3 registros · 2 buenos')
    expect(tc('nudge.syncing', 2)).toBe('Sincronizando 2 cambios…')
  })

  it('Spanish covers every English key', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort())
  })

  it('translates message descriptors at call time', () => {
    const message = { key: 'recap.headline.top', params: { name: 'Ana', deed: 'Hug', points: '+2' } } as const
    expect(tm(message)).toBe('Ana takes the week with “Hug” +2')
    setLocale('es')
    expect(tm(message)).toBe('Ana se lleva la semana con «Hug» +2')
  })

  it('formats dates and relative times in the active language', () => {
    const now = new Date('2026-03-10T20:00:00')
    expect(relativeTime('2026-03-10T19:30:00', now)).toBe('30m ago')
    expect(relativeTime('2026-03-09T10:00:00', now)).toBe('Yesterday')
    setLocale('es')
    expect(relativeTime('2026-03-10T19:30:00', now)).toBe('hace 30 min')
    expect(relativeTime('2026-03-09T10:00:00', now)).toBe('Ayer')
  })

  it('translates database error codes and presets', () => {
    setLocale('es')
    expect(friendlyMessage(new Error('DAILY_CAP: too many'))).toBe('Por hoy ya bastan los puntos malos. ¿Un abrazo? 🤗')
    expect(defaultPresets('es').map((p) => p.name)).toContain('Abrazo')
    expect(defaultPresets('en').map((p) => p.name)).toContain('Hug')
  })
})
