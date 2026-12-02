import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Mail } from 'lucide-react'
import { useRoom } from '../state/RoomProvider'
import { useT } from '../i18n'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

type Mode = 'signin' | 'signup' | 'magic'

/** Supabase redirects to `#error=…&error_description=…` when an email link fails (expired or already used). */
export function readAuthUrlError(translate: (key: 'auth.linkExpired' | 'auth.linkFailed', params?: Record<string, string>) => string, hash = typeof location !== 'undefined' ? location.hash : ''): string | null {
  const query = hash.includes('?') ? hash.split('?')[1]! : hash.replace(/^#/, '')
  const params = new URLSearchParams(query)
  if (!params.get('error')) return null
  const description = params.get('error_description') ?? ''
  return params.get('error_code') === 'otp_expired' || /expired|invalid/i.test(description)
    ? translate('auth.linkExpired')
    : translate('auth.linkFailed', { description })
}

/** Shown only in Supabase mode. Demo mode signs you in automatically. */
export function AuthPage() {
  const { t } = useT()
  useDocumentTitle(t('auth.docTitle'))
  const { actions } = useRoom()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(() => readAuthUrlError(t))
  // Show the link error once, then clean the address bar so a refresh doesn't repeat it.
  useEffect(() => {
    if (error && location.hash.includes('error=')) history.replaceState(null, '', location.pathname + location.search + '#/auth')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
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
          ? await actions.signUp(email.trim(), password).then((r) => (r.ok ? { ok: true as const, info: r.value.needsConfirmation ? t('auth.confirmEmail') : t('auth.accountCreated') } : r))
          : await actions.sendMagicLink(email.trim()).then((r) => (r.ok ? { ok: true as const, info: t('auth.checkInbox') } : r))
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    if (result.info) setInfo(result.info)
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 flex justify-end">
        <LanguageToggle />
      </div>
      <header className="mb-8 text-center">
        <div className="text-6xl" aria-hidden>
          💞
        </div>
        <h1 className="mt-3 font-display text-4xl">LoveScore</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">{t('auth.tagline')}</p>
      </header>

      <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-card bg-card p-5 shadow-card" noValidate>
        <div role="tablist" aria-label={t('auth.method')} className="flex gap-1 rounded-pill bg-line p-1 text-sm font-semibold">
          {(
            [
              ['signin', t('auth.signin')],
              ['signup', t('auth.signup')],
              ['magic', t('auth.magic')],
            ] as const
          ).map(([m, label]) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => (setMode(m), setError(null), setInfo(null))} className={`min-h-9 flex-1 rounded-pill ${mode === m ? 'bg-card shadow-sm' : 'text-muted'}`}>
              {label}
            </button>
          ))}
        </div>
        <Field label={t('auth.email')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required placeholder="you@example.com" />
        {mode !== 'magic' && (
          <Field label={t('auth.password')} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={6} required placeholder={t('auth.passwordPlaceholder')} />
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
          {mode === 'signin' ? t('auth.signin') : mode === 'signup' ? t('auth.signup') : (
            <>
              <Mail className="size-4" aria-hidden /> {t('auth.sendLink')}
            </>
          )}
        </Button>
      </form>

      <div className="mt-6 space-y-3 text-center text-sm">
        <Link to="/pair" className="font-semibold text-accent underline-offset-4 hover:underline">
          {t('auth.haveCode')}
        </Link>
        <div>
          <Button variant="secondary" size="sm" onClick={() => actions.setMode('local')}>
            {t('auth.tryDemo')}
          </Button>
        </div>
        <p className="text-xs text-muted">{t('home.justForFun')}</p>
      </div>
    </div>
  )
}
