// Supabase redirects to `#error=…&error_description=…` when an email link
// fails (expired or already used). The hash router would redirect away from
// that unknown route before the sign-in screen mounts, so the error is
// captured at startup and handed over when the sign-in screen appears.
import { t } from '../i18n/core.ts'

const KEY = 'lovescore.auth_error'

/** Human message for a redirect hash, or null when it carries no error. */
export function readAuthUrlError(hash: string): string | null {
  const query = hash.includes('?') ? hash.split('?')[1]! : hash.replace(/^#\/?/, '')
  const params = new URLSearchParams(query)
  if (!params.get('error')) return null
  const description = params.get('error_description') ?? ''
  return params.get('error_code') === 'otp_expired' || /expired|invalid/i.test(description) ? t('auth.linkExpired') : t('auth.linkFailed', { description })
}

/** Called once at startup, before the router renders. */
export function captureAuthUrlError(hash = location.hash): void {
  const message = readAuthUrlError(hash)
  if (!message) return
  try {
    sessionStorage.setItem(KEY, message)
  } catch {
    /* storage unavailable */
  }
  history.replaceState(null, '', location.pathname + location.search + '#/auth')
}

/** Returns the captured message once. */
export function takeAuthUrlError(): string | null {
  try {
    const message = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return message
  } catch {
    return null
  }
}
