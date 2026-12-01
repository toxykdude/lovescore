import { describe, expect, it } from 'vitest'
import { errorCode, friendlyMessage } from './errors'

describe('friendlyMessage', () => {
  it('maps database guard codes to warm messages', () => {
    expect(errorCode(new Error('DAILY_CAP: that is enough'))).toBe('DAILY_CAP')
    expect(friendlyMessage(new Error('PEACE_TREATY: scoring is paused'))).toContain('🕊️')
    expect(friendlyMessage(new Error('ROOM_FULL: two people'))).toContain('two people')
  })
  it('explains network failures and passes other messages through', () => {
    expect(friendlyMessage(new TypeError('Failed to fetch'))).toContain('offline')
    expect(friendlyMessage(new Error('Email not confirmed'))).toBe('Email not confirmed')
    expect(friendlyMessage(undefined)).toBe('Something went wrong. Try again?')
  })
})
