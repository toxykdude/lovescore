import { Plus } from 'lucide-react'
import { DAILY_NEG_CAP, negativeUsedToday } from '../../lib/scoring'
import type { Category, Entry, Player } from '../../lib/types'
import { useT } from '../../i18n'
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
  const { t } = useT()
  const used = negativeUsedToday(recentEntries, actor.id)
  const good = categories.filter((c) => c.type === 'good')
  const bad = categories.filter((c) => c.type === 'bad')
  // A preset is tappable while it fits in today's remaining bad-point budget.
  const fits = (c: Category) => c.default_points > 0 || used - c.default_points <= DAILY_NEG_CAP
  const capped = bad.length > 0 && bad.every((c) => !fits(c))

  return (
    <section aria-label={t('home.quickAddAria')} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">{t('home.logSomething')}</h2>
        <WhoToggle actorName={partnerName} value={who} onChange={onWhoChange} />
      </div>
      <p className="-mt-2 text-sm text-muted">{t('home.tapHint')}</p>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-good-text">{t('home.good')}</h3>
        <div className="grid grid-cols-2 gap-2">
          {good.map((c) => (
            <PresetButton key={c.id} cat={c} actorName={actor.display_name} onPick={() => onPick(c)} disabled={disabled} />
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-bad-text">{t('home.notSoGood')}</h3>
          {used > 0 && (
            <span className="tabular text-xs font-semibold text-muted" aria-label={t('home.capAria', { used, cap: DAILY_NEG_CAP })}>
              <span aria-hidden>{t('home.capShort', { used, cap: DAILY_NEG_CAP })}</span>
            </span>
          )}
        </div>
        {capped ? (
          <p className="rounded-2xl border border-bad/25 bg-bad-soft/60 px-4 py-3 text-sm">{t('home.capReached', { name: actor.display_name })}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {bad.map((c) => (
              <PresetButton key={c.id} cat={c} actorName={actor.display_name} onPick={() => onPick(c)} disabled={disabled || !fits(c)} />
            ))}
          </div>
        )}
      </div>

      <Button variant="secondary" full onClick={onCustom} disabled={disabled}>
        <Plus className="size-4" aria-hidden /> {t('home.customEntry')}
      </Button>
    </section>
  )
}

/** "I did it" / "<partner> did it". `actorName` is the partner's display name. */
export function WhoToggle({ actorName, value, onChange }: { actorName: string; value: Who; onChange: (w: Who) => void }) {
  const { t } = useT()
  return (
    <Segmented<Who>
      label={t('home.whoDidIt')}
      size="sm"
      value={value}
      onChange={onChange}
      options={[
        { value: 'me', label: t('home.iDidIt') },
        { value: 'partner', label: t('home.partnerDidIt', { name: actorName }) },
      ]}
    />
  )
}
