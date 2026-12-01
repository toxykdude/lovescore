import { LOCALES, LOCALE_NAMES, useT } from '../../i18n'

/** EN | ES switch. Lives in Settings and on the first-run screens. */
export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useT()
  return (
    <div role="radiogroup" aria-label={t('common.language')} className="inline-flex rounded-pill bg-line p-1">
      {LOCALES.map((l) => (
        <button
          key={l}
          role="radio"
          aria-checked={locale === l}
          aria-label={LOCALE_NAMES[l]}
          lang={l}
          onClick={() => setLocale(l)}
          className={`min-h-9 rounded-pill font-semibold transition-colors ${compact ? 'px-2.5 text-xs' : 'min-w-20 px-3 text-sm'} ${
            locale === l ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {compact ? l.toUpperCase() : LOCALE_NAMES[l]}
        </button>
      ))}
    </div>
  )
}
