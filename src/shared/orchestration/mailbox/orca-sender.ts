import { BOT_ITEM_MAIL_SENDER } from '../../bots/bot-item-mail-sender'
import { QUESTION_MAIL_SENDER } from '../../session-board/session-board-entry'

// Not the `orca:` prefix: `from` is caller-chosen, and callerMailProvenance refuses only named senders.
const ORCA_SENDERS: ReadonlySet<string> = new Set([BOT_ITEM_MAIL_SENDER, QUESTION_MAIL_SENDER])

/** Orca's own item and question mail have no mailbox: a reply to one reaches nobody. */
export function isOrcaSender(from: string): boolean {
  return ORCA_SENDERS.has(from)
}
