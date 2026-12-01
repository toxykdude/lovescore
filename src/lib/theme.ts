// Light / dark / system theme, persisted per device.
export type Theme = 'light' | 'dark' | 'system'
const KEY = 'lovescore.theme'

export const getTheme = (): Theme => {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
  } catch {
    return 'system'
  }
}

export const prefersDark = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches

export function resolvedTheme(theme: Theme = getTheme()): 'light' | 'dark' {
  return theme === 'system' ? (prefersDark() ? 'dark' : 'light') : theme
}

export function applyTheme(theme: Theme): 'light' | 'dark' {
  const resolved = resolvedTheme(theme)
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    /* ignore */
  }
  return resolved
}

export function watchSystemTheme(cb: (resolved: 'light' | 'dark') => void): () => void {
  const mq = matchMedia('(prefers-color-scheme: dark)')
  const handler = () => cb(applyTheme(getTheme()))
  mq.addEventListener('change', handler)
  return () => mq.removeEventListener('change', handler)
}
