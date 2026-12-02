import { describe, expect, it } from 'vitest'
import { errorCode, friendlyMessage } from './errors'
import { isNetworkError } from '../queue'

describe('plain PostgREST error objects (what supabase-js returns)', () => {
  it('expose their code and message without being Error instances', () => {
    const err = { message: 'DAILY_CAP: that is enough', code: 'P0001', details: null, hint: null }
    expect(err instanceof Error).toBe(false)
    expect(errorCode(err)).toBe('DAILY_CAP')
    expect(friendlyMessage(err)).toContain('hug')
  })
  it('are recognised as network failures', () => {
    expect(isNetworkError({ message: 'TypeError: Failed to fetch', details: '' })).toBe(true)
  })
})

describe('friendlyMessage', () => {
  it('maps database guard codes to warm messages', () => {
    expect(errorCode(new Error('DAILY_CAP: that is enough'))).toBe('DAILY_CAP')
    expect(friendlyMessage(new Error('PEACE_TREATY: scoring is paused'))).toContain('🕊️')
    expect(friendlyMessage(new Error('ROOM_FULL: two people'))).toContain('two people')
  })
  it('explains network failures and passes other messages through', () => {
    expect(friendlyMessage(new TypeError('Failed to fetch'))).toContain('offline')
    expect(friendlyMessage(new Error('Email not confirmed'))).toBe('Confirm your email first (check your inbox).')
    expect(friendlyMessage(new Error('Invalid login credentials'))).toBe("That email and password don't match.")
    expect(friendlyMessage(undefined)).toBe('Something went wrong. Try again?')
  })
})
