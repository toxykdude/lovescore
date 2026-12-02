import { HashRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import { RoomProvider, useRoom } from './state/RoomProvider'
import { ToastProvider } from './state/ToastProvider'
import { ErrorBoundary } from './components/layout/ErrorBoundary'
import { useT } from './i18n'
import { AppShell } from './components/layout/AppShell'
import { HomeSkeleton } from './components/ui/Skeleton'
import { OfflineBanner } from './components/scoreboard/Nudges'
import { Button } from './components/ui/Button'
import { AuthPage } from './pages/AuthPage'
import { PairPage } from './pages/PairPage'
import { HomePage } from './pages/HomePage'
import { FeedPage } from './pages/FeedPage'
import { RewardsPage } from './pages/RewardsPage'
// Charts (recharts) only load when a charts screen is opened.
const RecapPage = lazy(() => import('./pages/RecapPage').then((m) => ({ default: m.RecapPage })))
const StatsPage = lazy(() => import('./pages/StatsPage').then((m) => ({ default: m.StatsPage })))
import { SettingsPage } from './pages/SettingsPage'
import { HistoryPage } from './pages/HistoryPage'

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <RoomProvider>
          <HashRouter>
            <ScrollToTop />
            <Suspense fallback={<div className="mx-auto max-w-md px-4 pt-3"><HomeSkeleton /></div>}>
            <Routes>
              <Route path="/auth" element={<AuthGate />} />
              <Route path="/pair" element={<PairGate />} />
              <Route path="/join" element={<PairPage />} />
              <Route element={<RequireRoom />}>
                <Route element={<Shell />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/feed" element={<FeedPage />} />
                  <Route path="/rewards" element={<RewardsPage />} />
                  <Route path="/recap" element={<RecapPage />} />
                  <Route path="/stats" element={<StatsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </Suspense>
          </HashRouter>
        </RoomProvider>
      </ToastProvider>
    </ErrorBoundary>
  )
}

/** Sign-in is only for people without a session; anyone signed in is sent on to their room. */
function AuthGate() {
  const { status } = useRoom()
  if (status === 'loading') return <div className="mx-auto max-w-md px-4 pt-3" aria-busy="true" aria-label="Loading"><HomeSkeleton /></div>
  if (status === 'anon') return <AuthPage />
  return <Navigate to="/" replace />
}

/** Pairing screen: once you have a room, the home screen takes over. */
function PairGate() {
  const { status } = useRoom()
  if (status === 'ready') return <Navigate to="/" replace />
  return <PairPage />
}

/** Hash routing keeps the scroll position; every page should start at the top. */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

/** Sends people to the right door: sign in → pair up → room. */
function RequireRoom() {
  const { status, error, reload, mode } = useRoom()
  const { t } = useT()
  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-md px-4 pt-3" aria-busy="true" aria-label={t('app.loadingAria')}>
        <HomeSkeleton />
      </div>
    )
  }
  // Only Supabase has accounts; the self-hosted server pairs by invite code directly.
  if (status === 'anon') return <Navigate to={mode === 'supabase' ? '/auth' : '/pair'} replace />
  if (status === 'unpaired') return <Navigate to="/pair" replace />
  if (status === 'error') {
    return (
      <div className="mx-auto max-w-md px-4 pt-16 text-center">
        <div className="text-5xl" aria-hidden>
          📶
        </div>
        <h1 className="mt-4 font-display text-2xl">{t('app.loadErrorTitle')}</h1>
        <p className="mt-2 text-sm text-muted">{error}</p>
        <Button className="mt-6" onClick={() => void reload()}>
          {t('common.tryAgain')}
        </Button>
      </div>
    )
  }
  return <Outlet />
}

function Shell() {
  const { room, pending, online, stale } = useRoom()
  return (
    <AppShell banner={room ? <OfflineBanner offline={!online} stale={stale} pending={pending.length} /> : null}>
      <Outlet />
    </AppShell>
  )
}
