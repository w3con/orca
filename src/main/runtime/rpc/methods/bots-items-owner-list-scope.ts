import { BOT_ITEM_LIMITS, BOT_ITEM_STATUSES } from '../../../../shared/bots/bot-items'
import type { BotItemListQuery } from '../../../bots/bot-items-reads'

/** What a read of the owner's list narrows to besides the bot and chat, or null for the whole list: the
 *  unsnoozed needs_you items only (the scope botItemNeedsYouCounts counts), or what a notice named (an absent
 *  one is deleted or out of scope). Either comes with the counts. */
export function ownerListScope(params: {
  needsYouOnly?: boolean
  uids?: string[]
}): Pick<BotItemListQuery, 'statuses' | 'activeAtMost' | 'uids' | 'limit'> | null {
  if (params.needsYouOnly) {
    return { statuses: ['needs_you'], activeAtMost: Date.now(), limit: BOT_ITEM_LIMITS.listPageMax }
  }
  return params.uids
    ? { statuses: BOT_ITEM_STATUSES, uids: params.uids, limit: params.uids.length }
    : null
}
