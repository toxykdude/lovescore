import { t } from '../../i18n'

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />
}

export function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label={t('skeleton.scoreboard')} className="space-y-4">
      <div className="flex justify-center">
        <Skeleton className="h-10 w-64 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-3 rounded-card bg-card p-4">
            <Skeleton className="mx-auto size-10 rounded-full" />
            <Skeleton className="mx-auto h-4 w-16" />
            <Skeleton className="mx-auto h-12 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="h-16 rounded-card" />
      <div className="grid grid-cols-2 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 rounded-card" />
        ))}
      </div>
    </div>
  )
}
