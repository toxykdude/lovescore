// Picks the backend. Supabase when env vars are configured (and the user has
// not asked for the demo), otherwise the local demo backend.
import { LocalRepository } from './local'
import { SupabaseRepository } from './supabase'
import type { Repository } from './types'

const MODE_KEY = 'lovescore.mode'

export const supabaseConfigured = () =>
  Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)

export type Mode = 'supabase' | 'local'

export function resolveMode(): Mode {
  if (!supabaseConfigured()) return 'local'
  try {
    return localStorage.getItem(MODE_KEY) === 'local' ? 'local' : 'supabase'
  } catch {
    return 'supabase'
  }
}

export function setMode(mode: Mode) {
  try {
    if (mode === 'local') localStorage.setItem(MODE_KEY, 'local')
    else localStorage.removeItem(MODE_KEY)
  } catch {
    /* storage unavailable: mode falls back to default on next load */
  }
}

export function createRepository(mode: Mode = resolveMode()): Repository {
  if (mode === 'supabase') {
    return new SupabaseRepository({ url: import.meta.env.VITE_SUPABASE_URL!, anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY! })
  }
  return new LocalRepository()
}

export type { Repository }
export { ok, fail } from './types'
export type { Result } from './types'
