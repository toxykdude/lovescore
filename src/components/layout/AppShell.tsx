import { NavLink } from 'react-router-dom'
import { Gift, Heart, Home, ScrollText, Settings } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT, type MessageKey } from '../../i18n'

const tabs: Array<{ to: string; label: MessageKey; icon: typeof Home; end: boolean }> = [
  { to: '/', label: 'nav.home', icon: Home, end: true },
  { to: '/feed', label: 'nav.feed', icon: ScrollText, end: false },
  { to: '/rewards', label: 'nav.rewards', icon: Gift, end: false },
  { to: '/recap', label: 'nav.recap', icon: Heart, end: false },
  { to: '/settings', label: 'nav.settings', icon: Settings, end: false },
]

/** Mobile shell: one column, sticky bottom tab bar with safe-area padding. */
export function AppShell({ children, banner }: { children: ReactNode; banner?: ReactNode }) {
  const { t } = useT()
  return (
    <div className="min-h-dvh pb-[calc(env(safe-area-inset-bottom)+4.5rem)]">
      <div className="mx-auto w-full max-w-md px-4 pt-3 sm:px-6">
        {banner}
        <main id="main">{children}</main>
      </div>
      <nav
        aria-label={t('nav.main')}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-md grid-cols-5">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                  isActive ? 'text-accent' : 'text-muted hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${isActive ? 'bg-accent-soft' : ''}`}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span>{t(label)}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

export function PageHeader({ title, subtitle, right, emoji }: { title: string; subtitle?: string; right?: ReactNode; emoji?: string }) {
  return (
    <header className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h1 className="font-display text-[28px] leading-tight tracking-tight">
          {emoji && (
            <span aria-hidden className="mr-1.5">
              {emoji}
            </span>
          )}
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </header>
  )
}
