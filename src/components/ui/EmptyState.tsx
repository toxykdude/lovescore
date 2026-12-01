import type { ReactNode } from 'react'

export function EmptyState({ icon, title, children, action }: { icon: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line bg-card/60 px-6 py-10 text-center">
      <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-full bg-accent-soft text-3xl" aria-hidden>
        {icon}
      </div>
      <h3 className="font-display text-xl">{title}</h3>
      {children && <p className="mt-1.5 text-sm leading-relaxed text-muted">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}
