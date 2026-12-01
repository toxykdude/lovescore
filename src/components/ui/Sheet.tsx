import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import { useT } from '../../i18n'

/** Bottom sheet on phones, centred dialog on larger screens. Traps focus, closes on Esc/backdrop. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  describedBy,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  describedBy?: string
}) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const { t } = useT()

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const panelEl = panel.current
    panelEl?.focus()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab' || !panelEl) return
      const focusables = panelEl.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')
      if (focusables.length === 0) return
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.18 }}
        >
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={describedBy}
            tabIndex={-1}
            initial={{ y: reduce ? 0 : 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: reduce ? 0 : 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-sheet bg-card p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-sheet outline-none sm:rounded-card"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id={titleId} className="font-display text-xl leading-tight">
                {title}
              </h2>
              <button onClick={onClose} aria-label={t('common.close')} className="-mr-2 -mt-1 rounded-full p-2 text-muted hover:bg-line hover:text-ink">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {children}
            {footer && <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
