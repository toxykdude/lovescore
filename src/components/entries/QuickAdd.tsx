import { Plus } from 'lucide-react'
import { DAILY_NEG_CAP, negativeUsedToday } from '../../lib/scoring'
import type { Category, Entry, Player } from '../../lib/types'
import { Button } from '../ui/Button'
import { Segmented } from '../ui/Segmented'
import { PresetButton } from './PresetButton'

export type Who = 'me' | 'partner'

/** Preset grid plus the custom-entry button. `who` decides who the points land on. */
export function QuickAdd({
  categories,
  actor,
  partnerName,
  onPick,
  onCustom,
  disabled,
  recentEntries,
  who = 'me',
  onWhoChange,
}: {
  categories: Category[]
  /** Whoever the points will land on right now. */
  actor: Player
  /** The other person: the toggle reads "<partner> did it". */
  partnerName: string
  onPick: (cat: Category) => void
  onCustom: () => void
  disabled?: boolean
  recentEntries: Entry[]
  who?: Who
  onWhoChange: (w: Who) => void
}) {
  const used = negativeUsedToday(recentEntries, actor.id)
  const good = categories.filter((c) => c.type === 'good')
  const bad = categories.filter((c) => c.type === 'bad')
  // A preset is tappable while it fits in today's remaining bad-point budget.
  const fits = (c: Category) => c.default_points > 0 || used - c.default_points <= DAILY_NEG_CAP
  const capped = bad.length > 0 && bad.every((c) => !fits(c))

  return (
    <section aria-label="Quick add" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">Log something</h2>
        <WhoToggle actorName={partnerName} value={who} onChange={onWhoChange} />
      </div>
      <p className="-mt-2 text-sm text-muted">Tap once and it's on the board. Points go to whoever did it.</p>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-good-text">Good 💗</h3>
        <div className="grid grid-cols-2 gap-2">
          {good.map((c) => (
            <PresetButton key={c.id} cat={c} actorName={actor.display_name} onPick={() => onPick(c)} disabled={disabled} />
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-bad-text">Not so good 🌫️</h3>
          {used > 0 && (
            <span className="tabular text-xs font-semibold text-muted" aria-label={`${used} of ${DAILY_NEG_CAP} bad points used today`}>
              {used}/{DAILY_NEG_CAP} today
            </span>
          )}
        </div>
        {capped ? (
          <p className="rounded-2xl border border-bad/25 bg-bad-soft/60 px-4 py-3 text-sm">
            {actor.display_name} hit the daily limit for bad points. That's enough — add a hug? 🤗
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {bad.map((c) => (
              <PresetButton key={c.id} cat={c} actorName={actor.display_name} onPick={() => onPick(c)} disabled={disabled || !fits(c)} />
            ))}
          </div>
        )}
      </div>

      <Button variant="secondary" full onClick={onCustom} disabled={disabled}>
        <Plus className="size-4" aria-hidden /> Custom entry
      </Button>
    </section>
  )
}

/** "I did it" / "<partner> did it". `actorName` is the partner's display name. */
export function WhoToggle({ actorName, value, onChange }: { actorName: string; value: Who; onChange: (w: Who) => void }) {
  return (
    <Segmented<Who>
      label="Who did it"
      size="sm"
      value={value}
      onChange={onChange}
      options={[
        { value: 'me', label: 'I did it' },
        { value: 'partner', label: `${actorName} did it` },
      ]}
    />
  )
}
