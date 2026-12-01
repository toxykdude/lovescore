import { motion, useReducedMotion } from 'motion/react'
import type { Category } from '../../lib/types'
import { Chip } from '../ui/Chip'
import { vibrate as haptics } from '../../lib/haptics'
import { useT } from '../../i18n'
import { signed } from '../../lib/format'

/** One-tap preset. Tap = logged instantly (under 5 seconds, thumb friendly). */
export function PresetButton({ cat, actorName, onPick, disabled }: { cat: Category; actorName: string; onPick: () => void; disabled?: boolean }) {
  const reduce = useReducedMotion()
  const { t } = useT()
  const good = cat.type === 'good'
  return (
    <motion.button
      whileTap={reduce ? undefined : { scale: 0.95 }}
      onClick={() => {
        haptics(good ? 8 : 18)
        onPick()
      }}
      disabled={disabled}
      aria-label={t('home.presetAria', { name: cat.name, points: signed(cat.default_points), actor: actorName })}
      className={`flex min-h-16 w-full items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left shadow-card transition-colors disabled:opacity-50 ${
        good ? 'border-good/25 bg-card hover:bg-good-soft/50' : 'border-bad/25 bg-card hover:bg-bad-soft/50'
      }`}
    >
      <span className="text-2xl" aria-hidden>
        {cat.emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{cat.name}</span>
        <Chip tone={good ? 'good' : 'bad'} className="mt-0.5">
          {good ? '+' : ''}
          {cat.default_points}
        </Chip>
      </span>
    </motion.button>
  )
}
