import { motion, useReducedMotion } from 'motion/react'

export function ProgressBar({ value, max, tone = 'accent', label }: { value: number; max: number; tone?: 'accent' | 'good' | 'info'; label: string }) {
  const pct = max <= 0 ? 0 : Math.max(0, Math.min(100, (100 * value) / max))
  const reduce = useReducedMotion()
  const fill = { accent: 'bg-accent', good: 'bg-good', info: 'bg-info' }[tone]
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, Math.round(max))}
      className="h-2.5 w-full overflow-hidden rounded-pill bg-line"
    >
      <motion.div
        className={`h-full rounded-pill ${fill}`}
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={{ duration: reduce ? 0 : 0.5, ease: 'easeOut' }}
      />
    </div>
  )
}
