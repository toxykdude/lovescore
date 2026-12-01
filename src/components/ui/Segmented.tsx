import { useId, useRef, type KeyboardEvent } from 'react'

export interface Segment<T extends string> {
  value: T
  label: string
  icon?: React.ReactNode
}

/** Accessible radio group styled as a pill switch. Arrow keys move, Home/End jump. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className = '',
  size = 'md',
}: {
  value: T
  onChange: (v: T) => void
  options: Segment<T>[]
  label: string
  className?: string
  size?: 'sm' | 'md'
}) {
  const id = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    let next = index
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % options.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + options.length) % options.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = options.length - 1
    else return
    e.preventDefault()
    onChange(options[next]!.value)
    refs.current[next]?.focus()
  }

  return (
    <div role="radiogroup" aria-label={label} className={`inline-flex rounded-pill bg-line p-1 ${className}`}>
      {options.map((opt, i) => {
        const checked = opt.value === value
        return (
          <button
            key={opt.value}
            ref={(el) => void (refs.current[i] = el)}
            role="radio"
            aria-checked={checked}
            aria-labelledby={`${id}-${opt.value}`}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`flex-1 rounded-pill font-semibold transition-colors ${size === 'sm' ? 'min-h-8 px-3 text-xs' : 'min-h-10 px-3 text-sm'} ${
              checked ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            {opt.icon && <span aria-hidden>{opt.icon}</span>}
            <span id={`${id}-${opt.value}`}>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
