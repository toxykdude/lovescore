import { forwardRef, useId, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

const base =
  'w-full rounded-2xl border border-line bg-bg px-3.5 text-[16px] text-ink placeholder:text-muted/70 transition-colors focus:border-info focus:outline-none disabled:opacity-60'

export const Field = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }>(function Field(
  { label, hint, error, id, className = '', ...rest },
  ref,
) {
  const auto = useId()
  const inputId = id ?? auto
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={inputId} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hint && `${inputId}-hint`, error && `${inputId}-error`].filter(Boolean).join(' ') || undefined}
        className={`${base} min-h-12 ${error ? 'border-bad' : ''}`}
        {...rest}
      />
      {hint && !error && <p id={`${inputId}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && (
        <p id={`${inputId}-error`} role="alert" className="text-xs font-semibold text-bad-text">
          {error}
        </p>
      )}
    </div>
  )
})

export function TextArea({ label, hint, error, id, className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string }) {
  const auto = useId()
  const inputId = id ?? auto
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={inputId} className="block text-sm font-semibold">
        {label}
      </label>
      <textarea id={inputId} aria-invalid={error ? true : undefined} className={`${base} min-h-24 py-2.5 leading-relaxed ${error ? 'border-bad' : ''}`} {...rest} />
      <div className="flex justify-between gap-2 text-xs text-muted">
        {error ? (
          <p role="alert" className="font-semibold text-bad-text">
            {error}
          </p>
        ) : (
          <span>{hint}</span>
        )}
      </div>
    </div>
  )
}

export function Select({ label, className = '', children, hideLabel, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hideLabel?: boolean }) {
  return (
    <label className={`block ${className}`}>
      <span className={`mb-1.5 block text-sm font-semibold ${hideLabel ? 'sr-only' : ''}`}>{label}</span>
      <select className={`${base} min-h-11 py-1`} {...rest}>
        {children}
      </select>
    </label>
  )
}

export function EmojiPicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const options = ['🦊', '🐼', '🐸', '🦉', '🐰', '🐻', '🐱', '🐶', '🦁', '🐨', '🦄', '🐙', '🐝', '🦋', '🌻', '🌟', '🙂', '😎', '🥰', '🤓']
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((e) => (
        <button
          key={e}
          role="radio"
          aria-checked={value === e}
          aria-label={e}
          onClick={() => onChange(e)}
          className={`flex size-11 items-center justify-center rounded-full text-2xl transition-transform active:scale-90 ${
            value === e ? 'bg-accent-soft ring-2 ring-accent' : 'bg-line hover:bg-accent-soft/60'
          }`}
        >
          <span aria-hidden>{e}</span>
        </button>
      ))}
    </div>
  )
}
