// Maps database error codes (the "CODE: message" prefix raised by triggers and
// RPCs in the SQL migrations) to warm, human messages.
import { isNetworkError } from '../queue'

const MESSAGES: Record<string, string> = {
  PEACE_TREATY: '🕊️ Peace treaty is on. Talk it out, then lift it in Settings.',
  DAILY_CAP: "That's enough bad points for today. Add a hug? 🤗",
  ONLY_TARGET: 'Only the person this is about can accept, dispute or forgive.',
  ONLY_LOGGER: 'Only the person who logged this can change it.',
  FORGIVE_NEGATIVE_ONLY: 'Only bad deeds can be forgiven.',
  DISPUTE_NEEDS_NOTE: 'Say a word about why you disagree.',
  SIGN_LOCKED: "A good deed can't become a bad one (or the other way round).",
  IMMUTABLE: "Who did what can't be changed. Delete it and log it again.",
  ROOM_FULL: 'This room already has two people 💞',
  INVALID_CODE: "That code doesn't match any room.",
  ALREADY_PAIRED: 'You already share a room.',
  NEEDS_PARTNER: 'Invite your partner first, then load demo data.',
  INVALID_STATUS: 'New entries always start active.',
  NETWORK: "You look offline. We'll sync when you're back 📶",
}

/** The stable code of a database error, or null when it is not one of ours. */
export function errorCode(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const code = msg.split(':')[0]?.trim().toUpperCase() ?? ''
  return code in MESSAGES ? code : null
}

export function friendlyMessage(err: unknown): string {
  const code = errorCode(err)
  if (code) return MESSAGES[code]!
  if (isNetworkError(err)) return MESSAGES.NETWORK!
  if (err instanceof Error && err.message) return err.message
  return 'Something went wrong. Try again?'
}
