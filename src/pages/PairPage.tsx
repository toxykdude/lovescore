import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useRoom } from '../state/RoomProvider'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { errorCode } from '../lib/repo/errors'

/** First run after sign-up: create the room or join with an invite code. */
export function PairPage() {
  useDocumentTitle('Pair up')
  const { actions } = useRoom()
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
      setError(errorCode(result.error) === 'INVALID_CODE' ? "That code doesn't match any room. Double-check it with your partner." : result.error)
      return
    }
    navigate('/')
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <header className="mb-6 text-center">
        <div className="text-5xl" aria-hidden>
          🏠
        </div>
        <h1 className="mt-3 font-display text-3xl">Set up your room</h1>
        <p className="mt-2 text-sm text-muted">One creates the room, the other joins with the code. It only ever holds the two of you.</p>
      </header>
      <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-card bg-card p-5 shadow-card" noValidate>
        <div role="tablist" aria-label="Create or join" className="flex gap-1 rounded-pill bg-line p-1 text-sm font-semibold">
          {(
            [
              ['create', 'Create our room'],
              ['join', 'Join with a code'],
            ] as const
          ).map(([t, label]) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => (setTab(t), setError(null))} className={`min-h-9 flex-1 rounded-pill ${tab === t ? 'bg-card shadow-sm' : 'text-muted'}`}>
              {label}
            </button>
          ))}
        </div>
        <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="nickname" required placeholder="How your partner knows you" />
        {tab === 'join' && (
          <Field label="Invite code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} autoCapitalize="characters" autoComplete="off" required placeholder="6 letters, like K7PQ2X" hint="Your partner sees it on their home screen." />
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-2.5 text-sm font-semibold text-bad-text">
            {error}
          </p>
        )}
        <Button type="submit" full size="lg" loading={busy} disabled={!name.trim() || (tab === 'join' && code.trim().length < 4)}>
          {tab === 'create' ? 'Create our room' : 'Join the room'}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm">
        <Link to="/auth" className="font-semibold text-accent underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  )
}
