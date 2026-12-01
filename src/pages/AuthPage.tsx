import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Mail } from 'lucide-react'
import { useRoom } from '../state/RoomProvider'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { supabaseConfigured } from '../lib/repo'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

type Mode = 'signin' | 'signup' | 'magic'

/** Shown only in Supabase mode. Demo mode signs you in automatically. */
export function AuthPage() {
  useDocumentTitle('Sign in')
  const { actions } = useRoom()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInfo(null)
    const result =
      mode === 'signin'
        ? await actions.signIn(email.trim(), password).then((r) => (r.ok ? { ok: true as const, info: null as string | null } : r))
        : mode === 'signup'
          ? await actions.signUp(email.trim(), password).then((r) => (r.ok ? { ok: true as const, info: r.value.needsConfirmation ? 'Almost there — confirm your email, then sign in.' : 'Account created. Set up your room next.' } : r))
          : await actions.sendMagicLink(email.trim()).then((r) => (r.ok ? { ok: true as const, info: 'Check your inbox — the link signs you in.' } : r))
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    if (result.info) setInfo(result.info)
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <header className="mb-8 text-center">
        <div className="text-6xl" aria-hidden>
          💞
        </div>
        <h1 className="mt-3 font-display text-4xl">LoveScore</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">A private scoreboard for the two of you. Little kindnesses, counted with love.</p>
      </header>

      <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-card bg-card p-5 shadow-card" noValidate>
        <div role="tablist" aria-label="Sign in method" className="flex gap-1 rounded-pill bg-line p-1 text-sm font-semibold">
          {(
            [
              ['signin', 'Sign in'],
              ['signup', 'Create account'],
              ['magic', 'Email link'],
            ] as const
          ).map(([m, label]) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => (setMode(m), setError(null), setInfo(null))} className={`min-h-9 flex-1 rounded-pill ${mode === m ? 'bg-card shadow-sm' : 'text-muted'}`}>
              {label}
            </button>
          ))}
        </div>
        <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required placeholder="you@example.com" />
        {mode !== 'magic' && (
          <Field label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={6} required placeholder="At least 6 characters" />
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-2.5 text-sm font-semibold text-bad-text">
            {error}
          </p>
        )}
        {info && (
          <p role="status" className="rounded-2xl bg-good-soft px-4 py-2.5 text-sm font-semibold text-good-text">
            {info}
          </p>
        )}
        <Button type="submit" full size="lg" loading={busy}>
          {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : (
            <>
              <Mail className="size-4" aria-hidden /> Send me a link
            </>
          )}
        </Button>
      </form>

      <div className="mt-6 space-y-3 text-center text-sm">
        <Link to="/pair" className="font-semibold text-accent underline-offset-4 hover:underline">
          Have an invite code?
        </Link>
        <div>
          <Button variant="secondary" size="sm" onClick={() => actions.setMode('local')}>
            Try the demo (no account)
          </Button>
        </div>
        <p className="text-xs text-muted">
          {supabaseConfigured() ? '' : 'Demo mode: everything lives on this device. '}
          For fun — never a substitute for talking to each other.
        </p>
      </div>
    </div>
  )
}
