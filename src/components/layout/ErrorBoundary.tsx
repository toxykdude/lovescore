import { Component, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../../i18n'

interface State {
  error: Error | null
}

/** Last line of defence: a friendly screen instead of a white page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('LoveScore crashed', error, info)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="text-5xl" aria-hidden>
          💔
        </div>
        <h1 className="mt-4 font-display text-2xl">{t('app.crashTitle')}</h1>
        <p className="mt-2 text-muted">{t('app.crashBody')}</p>
        <button onClick={() => this.setState({ error: null })} className="mt-6 min-h-11 rounded-2xl bg-ink px-5 font-semibold text-bg">
          {t('common.tryAgain')}
        </button>
      </div>
    )
  }
}
