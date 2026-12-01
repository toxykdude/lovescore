// Tiny i18n runtime: no dependencies, typed keys, {param} interpolation and
// one/other plurals (all English and Spanish need). Non-React code calls `t()`
// directly; components use `useT()` and re-render when the locale changes.
import { useSyncExternalStore } from 'react'
import { en, type Message, type MessageKey, type MessageParams, type PluralKey } from './en'
import { es } from './es'

export type { Message, MessageKey, MessageParams, PluralKey }

export type Locale = 'en' | 'es'
export const LOCALES: Locale[] = ['en', 'es']
/** Language names in their own language, for the toggle. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', es: 'Español' }

const STORAGE_KEY = 'lovescore.locale'
const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, es }

function detect(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'en' || saved === 'es') return saved
  } catch {
    /* storage unavailable */
  }
  const browser = typeof navigator !== 'undefined' ? navigator.language : 'en'
  return browser.toLowerCase().startsWith('es') ? 'es' : 'en'
}

let current: Locale = detect()
const listeners = new Set<() => void>()

export function getLocale(): Locale {
  return current
}

/** Switch language, remember it, and tell the document (screen readers, hyphenation). */
export function setLocale(locale: Locale) {
  if (locale === current) return
  current = locale
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    /* ignore */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = locale
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function t(key: MessageKey, params?: MessageParams): string {
  const text = dictionaries[current][key] ?? en[key] ?? key
  return interpolate(text, params)
}

function interpolate(text: string, params?: MessageParams): string {
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m))
}

/** Plural: picks `key_one` or `key_other` and also interpolates `{count}`. */
export function tc(key: PluralKey, count: number, params: MessageParams = {}): string {
  const suffix = count === 1 ? '_one' : '_other'
  return t(`${key}${suffix}` as MessageKey, { ...params, count })
}

/** Translate a message descriptor (used for memoised data that must not bake in a language). */
export function tm(message: Message): string {
  return t(message.key, message.params)
}

function useLocaleValue() {
  return useSyncExternalStore(subscribe, getLocale, getLocale)
}

/** React binding. `t` is stable; components re-render on locale change because they subscribe. */
export function useT() {
  useLocaleValue()
  return { locale: current, t, tc, tm, setLocale }
}

if (typeof document !== 'undefined') document.documentElement.lang = current
