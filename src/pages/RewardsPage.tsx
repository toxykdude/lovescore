import { useEffect, useState } from 'react'
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useRoom } from '../state/RoomProvider'
import { PageHeader } from '../components/layout/AppShell'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Sheet } from '../components/ui/Sheet'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { Field } from '../components/ui/Field'
import { useConfetti } from '../components/effects/useConfetti'
import { lead, totals } from '../lib/scoring'
import { mergePending } from './HomePage'
import type { Reward, RewardInput } from '../lib/types'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function RewardsPage() {
  useDocumentTitle('Rewards')
  const { room, me, pending, actions } = useRoom()
  const confetti = useConfetti()
  const [form, setForm] = useState<{ open: boolean; reward: Reward | null }>({ open: false, reward: null })
  const [deleting, setDeleting] = useState<Reward | null>(null)

  if (!room || !me) return null
  const entries = mergePending(room.entries, pending)
  const seasonTotals = totals(entries, room.players.map((p) => p.id), new Date(room.couple.season_start))
  const { leaderId, margin } = lead(seasonTotals)
  const top = Math.max(0, ...Object.values(seasonTotals))
  const leader = room.players.find((p) => p.id === leaderId)
  const rewards = [...room.rewards].sort((a, b) => a.threshold - b.threshold)

  const claim = async (r: Reward) => {
    const ok = await actions.claimReward(r.id)
    if (ok) confetti('big')
  }

  return (
    <>
      <PageHeader
        title="Rewards"
        emoji="🎁"
        subtitle={leader ? `${leader.display_name} leads the season by ${margin}. First to the line unlocks each one.` : 'Milestones you reach together.'}
        right={
          <Button size="sm" onClick={() => setForm({ open: true, reward: null })} aria-label="New reward">
            <Plus className="size-4" aria-hidden /> New
          </Button>
        }
      />
      {rewards.length === 0 ? (
        <EmptyState icon="🎁" title="No rewards yet" action={<Button onClick={() => setForm({ open: true, reward: null })}>Add your first reward</Button>}>
          Agree on something lovely to unlock at 100 points.
        </EmptyState>
      ) : (
        <ul className="space-y-3" aria-label="Rewards">
          {rewards.map((r) => {
            const unlocked = top >= r.threshold
            const claimedBy = r.claimed_by ? room.players.find((p) => p.id === r.claimed_by) : null
            return (
              <li key={r.id}>
              <Card className={claimedBy ? 'opacity-80' : ''}>
                <div className="flex items-start gap-3">
                  <span className="text-3xl" aria-hidden>
                    {r.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold leading-snug">{r.title}</h2>
                    <p className="mt-0.5 text-xs text-muted">
                      at {r.threshold} pts{leader ? ` · ${leader.display_name} is at ${top}` : ''}
                    </p>
                    <div className="mt-2">
                      <ProgressBar value={top} max={r.threshold} tone={unlocked ? 'good' : 'accent'} label={`Progress to ${r.threshold} points`} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      {claimedBy ? (
                        <span className="inline-flex items-center gap-1 text-sm font-semibold text-good-text">
                          <Check className="size-4" aria-hidden /> Claimed by {claimedBy.display_name}
                        </span>
                      ) : unlocked ? (
                        <Button variant="good" size="sm" onClick={() => void claim(r)}>
                          Claim 🎉
                        </Button>
                      ) : (
                        <span className="text-xs text-muted">{r.threshold - top} pts to go</span>
                      )}
                      <span className="flex gap-1">
                        <button onClick={() => setForm({ open: true, reward: r })} aria-label={`Edit ${r.title}`} className="rounded-full p-2 text-muted hover:bg-line hover:text-ink">
                          <Pencil className="size-4" aria-hidden />
                        </button>
                        {claimedBy && (
                          <button onClick={() => void actions.unclaimReward(r.id)} aria-label={`Un-claim ${r.title}`} className="rounded-full p-2 text-muted hover:bg-line hover:text-ink">
                            <RotateCcw className="size-4" aria-hidden />
                          </button>
                        )}
                        <button onClick={() => setDeleting(r)} aria-label={`Delete ${r.title}`} className="rounded-full p-2 text-muted hover:bg-line hover:text-ink">
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </span>
                    </div>
                  </div>
                </div>
              </Card>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-4 text-center text-xs text-muted">Rewards reset with each season. Claiming is on your honour — it always is.</p>

      <RewardSheet open={form.open} reward={form.reward} onClose={() => setForm((f) => ({ ...f, open: false }))} />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this reward?"
        message={deleting ? `“${deleting.title}” disappears from the list. Your points are untouched.` : ''}
        confirmLabel="Remove"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void actions.deleteReward(deleting.id)
          setDeleting(null)
        }}
      />
    </>
  )
}

function RewardSheet({ open, reward, onClose }: { open: boolean; reward: Reward | null; onClose: () => void }) {
  const { actions } = useRoom()
  const [threshold, setThreshold] = useState('100')
  const [title, setTitle] = useState('')
  const [emoji, setEmoji] = useState('🎁')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setThreshold(String(reward?.threshold ?? 100))
      setTitle(reward?.title ?? '')
      setEmoji(reward?.emoji ?? '🎁')
    }
  }, [open, reward])

  const submit = async () => {
    setBusy(true)
    const input: RewardInput = { id: reward?.id, threshold: Number(threshold), title, emoji, sort: reward?.sort ?? 99 }
    const ok = await actions.saveReward(input)
    setBusy(false)
    if (ok) onClose()
  }
  const emojis = ['🎁', '🍷', '🥞', '🛋️', '🎬', '♨️', '✈️', '💆', '🍰', '🎮', '🌙', '🌸']
  return (
    <Sheet open={open} onClose={onClose} title={reward ? 'Edit reward' : 'New reward'} footer={
      <>
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={() => void submit()} loading={busy} disabled={!title.trim() || !(Number(threshold) > 0)}>{reward ? 'Save' : 'Add reward'}</Button>
      </>
    }>
      <div className="space-y-4">
        <Field label="Points needed" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value.replace(/[^0-9]/g, ''))} />
        <Field label="What do you win?" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Loser plans the next date night" />
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Icon</span>
          <div role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-2">
            {emojis.map((e) => (
              <button key={e} role="radio" aria-checked={emoji === e} aria-label={e} onClick={() => setEmoji(e)} className={`flex size-10 items-center justify-center rounded-full text-xl ${emoji === e ? 'bg-accent-soft ring-2 ring-accent' : 'bg-line'}`}>
                <span aria-hidden>{e}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  )
}
