// Picks the backend behind the single Repository interface:
//   1. Supabase when its env vars are configured (managed option)
//   2. The self-hosted server: VITE_SERVER_URL, or auto-detected on the same origin
//   3. Local demo mode (no backend)
// A stored override ("local") forces demo mode; "auto" clears it.
import { HttpRepository } from './http.ts'
import { LocalRepository } from './local.ts'
import { SupabaseRepository } from './supabase.ts'
import { fail, ok, type Mode, type Repository, type Result } from './types.ts'

export { fail, ok }
export type { Mode, Repository, Result }

const MODE_KEY = 'lovescore.mode'

export const supabaseConfigured = () =>
  Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
export const serverUrl = () => (import.meta.env.VITE_SERVER_URL ?? '').replace(/\/$/, '')

/** `true` when a self-hosted server answers on this origin (used for zero-config deployments). */
export async function probeSelfhost(base: string): Promise<boolean> {
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1500), cache: 'no-store' })
    if (!res.ok) return false
    const body = (await res.json()) as { app?: string }
    return body.app === 'lovescore'
  } catch {
    return false
  }
}

export function storedMode(): 'local' | null {
  try {
    return localStorage.getItem(MODE_KEY) === 'local' ? 'local' : null
  } catch {
    return null
  }
}

export function setMode(mode: Mode | 'auto') {
  try {
    if (mode === 'local') localStorage.setItem(MODE_KEY, 'local')
    else localStorage.removeItem(MODE_KEY)
  } catch {
    /* storage unavailable: mode falls back to default on next load */
  }
}

export async function createRepository(): Promise<Repository> {
  if (storedMode() !== 'local') {
    if (supabaseConfigured()) return new SupabaseRepository({ url: import.meta.env.VITE_SUPABASE_URL!, anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY! })
    if (serverUrl()) return new HttpRepository(serverUrl())
    if (await probeSelfhost('')) return new HttpRepository('')
  }
  return new LocalRepository()
}

/** Shareable invite link for a room code (works for every backend; routing is hash-based). */
export function inviteUrl(code: string): string {
  const base = typeof location !== 'undefined' ? location.origin + location.pathname : ''
  return `${base}#/join?code=${encodeURIComponent(code)}`
}
