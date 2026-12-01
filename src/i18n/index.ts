// React binding for the i18n runtime (see core.ts).
import { useSyncExternalStore } from 'react'
import { getLocale, setLocale, subscribe, t, tc, tm } from './core'

export * from './core'

function useLocaleValue() {
  return useSyncExternalStore(subscribe, getLocale, getLocale)
}

/** React binding. Components re-render on locale change because they subscribe. */
export function useT() {
  useLocaleValue()
  return { locale: getLocale(), t, tc, tm, setLocale }
}
