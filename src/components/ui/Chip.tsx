import type { HTMLAttributes } from 'react'

type Tone = 'neutral' | 'good' | 'bad' | 'info' | 'accent'

const tones: Record<Tone, string> = {
  neutral: 'bg-line text-ink',
  good: 'bg-good-soft text-good-text',
  bad: 'bg-bad-soft text-bad-text',
  info: 'bg-info-soft text-info',
  accent: 'bg-accent-soft text-accent',
}

export function Chip({ tone = 'neutral', className = '', ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-semibold ${tones[tone]} ${className}`} {...rest} />
}
