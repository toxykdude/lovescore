// Optional: the same contract against a real Supabase project. Provide
//   TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY and three fresh accounts
//   TEST_A_EMAIL / TEST_A_PASSWORD, TEST_B_*, TEST_C_*
// Skipped otherwise. Fresh accounts are required because the daily cap is real.
import { describe } from 'vitest'
import { runRepoContract } from './contract'
import { SupabaseRepository } from './supabase'

const env = import.meta.env
const creds = (k: string) => ({ email: env[`TEST_${k}_EMAIL`] as string | undefined, password: env[`TEST_${k}_PASSWORD`] as string | undefined })
const ready = () =>
  Boolean(env.TEST_SUPABASE_URL && env.TEST_SUPABASE_ANON_KEY && ['A', 'B', 'C'].every((k) => creds(k).email && creds(k).password))

describe.skipIf(!ready())('SupabaseRepository', () => {
  runRepoContract(
    async () => {
      const make = async (k: 'A' | 'B' | 'C') => {
        const repo = new SupabaseRepository({ url: env.TEST_SUPABASE_URL!, anonKey: env.TEST_SUPABASE_ANON_KEY!, store: memory() })
        const { email, password } = creds(k)
        const signed = await repo.signIn(email!, password!)
        if (!signed.ok) throw new Error(`sign in ${k} failed: ${signed.error}`)
        await repo.loadRoom()
        return repo
      }
      const [a, b, c] = await Promise.all([make('A'), make('B'), make('C')])
      return { mode: 'supabase' as const, a, b, c }
    },
    { freshAccounts: true },
  )
})

function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
