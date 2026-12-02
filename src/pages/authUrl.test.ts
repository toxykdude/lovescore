import { describe, expect, it } from 'vitest'
import { readAuthUrlError } from './AuthPage'

const t = (key: 'auth.linkExpired' | 'auth.linkFailed', params?: Record<string, string>) => (key === 'auth.linkExpired' ? 'expired' : `failed: ${params?.description}`)
describe('readAuthUrlError', () => {
  it('ignores normal routes', () => {
    expect(readAuthUrlError(t, '#/auth')).toBeNull()
    expect(readAuthUrlError(t, '#/join?code=ABC123')).toBeNull()
    expect(readAuthUrlError(t, '')).toBeNull()
  })
  it('explains an expired or used email link', () => {
    expect(readAuthUrlError(t, '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=')).toBe('expired')
    expect(readAuthUrlError(t, '#/?error=access_denied&error_description=Email%20link%20is%20invalid')).toBe('expired')
  })
  it('passes other descriptions through', () => {
    expect(readAuthUrlError(t, '#error=server_error&error_description=Something+else')).toBe('failed: Something else')
  })
})
