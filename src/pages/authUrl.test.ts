import { beforeEach, describe, expect, it } from 'vitest'
import { setLocale } from '../i18n/core'
import { captureAuthUrlError, readAuthUrlError, takeAuthUrlError } from '../lib/authUrlError'

beforeEach(() => setLocale('en'))

describe('email-link redirect errors', () => {
  it('ignores normal routes', () => {
    expect(readAuthUrlError('#/auth')).toBeNull()
    expect(readAuthUrlError('#/join?code=ABC123')).toBeNull()
    expect(readAuthUrlError('')).toBeNull()
  })
  it('explains an expired or used email link in the active language', () => {
    expect(readAuthUrlError('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=')).toContain('expired or was already used')
    expect(readAuthUrlError('#/?error=access_denied&error_description=Email%20link%20is%20invalid')).toContain('sign in with your password')
    setLocale('es')
    expect(readAuthUrlError('#error=access_denied&error_code=otp_expired')).toContain('contraseña')
  })
  it('passes other descriptions through', () => {
    expect(readAuthUrlError('#error=server_error&error_description=Something+else')).toBe('The email link did not work: Something else')
  })
  it('is captured before the router redirects and handed over once', () => {
    history.replaceState(null, '', '/#/error=access_denied&error_code=otp_expired')
    captureAuthUrlError()
    expect(location.hash).toBe('#/auth')
    expect(takeAuthUrlError()).toContain('expired or was already used')
    expect(takeAuthUrlError()).toBeNull()
  })
})
