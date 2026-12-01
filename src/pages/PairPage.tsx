import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useRoom } from '../state/RoomProvider'
import { useT } from '../i18n'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { errorCode } from '../lib/repo/errors'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

/** First run after sign-up: create the room or join with an invite code. */
export function PairPage() {
  const { t } = useT()
  useDocumentTitle(t('pair.docTitle'))
  const { actions, mode } = useRoom()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const presetCode = (params.get('code') ?? '').toUpperCase()
  const [tab, setTab] = useState<'create' | 'join'>(presetCode ? 'join' : 'create')
  const [name, setName] = useState('')
  const [code, setCode] = useState(presetCode)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const result = tab === 'create' ? await actions.createRoom(name.trim()) : await actions.joinRoom(code, name.trim())
    setBusy(false)
    if (!result.ok) {
      // The code is wrong: say so plainly and let them try again.
      setError(errorCode(result.error) === 'INVALID_CODE' ? t('pair.invalidCode') : result.error)
      return
    }
    navigate('/')
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <div className="mb-6 flex justify-end">
        <LanguageToggle />
      </div>
      <header className="mb-6 text-center">
        <div className="text-5xl" aria-hidden>
          🏠
        </div>
        <h1 className="mt-3 font-display text-3xl">{t('pair.heading')}</h1>
        <p className="mt-2 text-sm text-muted">{t('pair.body')}</p>
      </header>
      <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-card bg-card p-5 shadow-card" noValidate>
        <div role="tablist" aria-label={t('pair.tabsAria')} className="flex gap-1 rounded-pill bg-line p-1 text-sm font-semibold">
          {(
            [
              ['create', t('pair.tabCreate')],
              ['join', t('pair.tabJoin')],
            ] as const
          ).map(([tb, label]) => (
            <button key={tb} type="button" role="tab" aria-selected={tab === tb} onClick={() => (setTab(tb), setError(null))} className={`min-h-9 flex-1 rounded-pill ${tab === tb ? 'bg-card shadow-sm' : 'text-muted'}`}>
              {label}
            </button>
          ))}
        </div>
        <Field label={t('pair.yourName')} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="nickname" required placeholder={t('pair.namePlaceholder')} />
        {tab === 'join' && (
          <Field label={t('pair.inviteCode')} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} autoCapitalize="characters" autoComplete="off" required placeholder={t('pair.codePlaceholder')} hint={t('pair.codeHint')} />
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-2.5 text-sm font-semibold text-bad-text">
            {error}
          </p>
        )}
        <Button type="submit" full size="lg" loading={busy} disabled={!name.trim() || (tab === 'join' && code.trim().length < 4)}>
          {tab === 'create' ? t('pair.tabCreate') : t('pair.join')}
        </Button>
      </form>
      {mode === 'supabase' && (
        <p className="mt-4 text-center text-sm">
          <Link to="/auth" className="font-semibold text-accent underline-offset-4 hover:underline">
            {t('pair.backToSignIn')}
          </Link>
        </p>
      )}
    </div>
  )
}
