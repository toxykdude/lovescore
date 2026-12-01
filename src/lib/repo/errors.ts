// Maps database error codes (the "CODE: message" prefix raised by triggers and
// RPCs in the SQL migrations, and by the local backend) to warm, human messages
// in the active language.
import { isNetworkError } from '../queue'
import { t, type MessageKey } from '../../i18n/core'

const CODES = [
  'PEACE_TREATY',
  'DAILY_CAP',
  'ONLY_TARGET',
  'ONLY_LOGGER',
  'FORGIVE_NEGATIVE_ONLY',
  'DISPUTE_NEEDS_NOTE',
  'SIGN_LOCKED',
  'IMMUTABLE',
  'ROOM_FULL',
  'INVALID_CODE',
  'ALREADY_PAIRED',
  'NEEDS_PARTNER',
  'INVALID_STATUS',
  'INVALID_POINTS',
  'INVALID_NOTE',
  'INVALID_NAME',
  'INVALID_REWARD',
  'NOT_FOUND',
  'NOT_PAIRED',
  'UNAUTHENTICATED',
] as const
type Code = (typeof CODES)[number]

/** Messages Supabase Auth returns verbatim, mapped to our keys. */
const AUTH_MESSAGES: Array<[RegExp, MessageKey]> = [
  [/invalid login credentials/i, 'err.INVALID_CREDENTIALS'],
  [/email not confirmed/i, 'err.EMAIL_NOT_CONFIRMED'],
  [/already (registered|exists)/i, 'err.USER_EXISTS'],
  [/only request this once every/i, 'err.RATE_LIMIT'],
  [/rate limit/i, 'err.RATE_LIMIT'],
]

/** The stable code of a database error, or null when it is not one of ours. */
export function errorCode(err: unknown): Code | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const code = msg.split(':')[0]?.trim().toUpperCase() ?? ''
  return (CODES as readonly string[]).includes(code) ? (code as Code) : null
}

export function friendlyMessage(err: unknown): string {
  const code = errorCode(err)
  if (code) return t(`err.${code}` as MessageKey)
  if (isNetworkError(err)) return t('err.NETWORK')
  const msg = err instanceof Error ? err.message : ''
  const auth = AUTH_MESSAGES.find(([re]) => re.test(msg))
  if (auth) return t(auth[1])
  return msg || t('err.generic')
}
