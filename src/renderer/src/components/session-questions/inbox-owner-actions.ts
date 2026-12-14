// Everything the owner does from the Inbox, sent to the host that holds the entry or runs the bot; a board
// entry dealt with moves into its host's archive at once, ahead of the next read.
import { toast } from 'sonner'
import type { Translate } from '@/i18n/use-translate'
import { emitBotsChangedWindowEvent } from '@/lib/bots-changed-window-event'
import { setBotItemsStatus } from '../bots/items/bot-item-bulk-writes'
import { commentOnBotItem } from '../bots/items/use-bot-items'
import type { BoardFeedItem, BotFeedItem } from './all-owner-feed-items'
import { isBotItemReplacedError } from './BotNeedsYouItemCard'
import type { InboxNotesReadFailure } from './InboxMarkAllRead'
import { settleInboxBoardEntry } from './inbox-board-store'
import {
  answerQuestion,
  boardHostFailureText,
  deleteArchivedEntries,
  dismissQuestion,
  groupByBoardHost,
  markNoteRead,
  markNotesRead,
  onEachBoardHost
} from './session-board-owner-calls'
import type { InboxArchiveDeleter } from './use-inbox-archive-delete'

export type InboxOwnerActions = {
  answer: (item: BoardFeedItem, text: string) => Promise<void>
  dismiss: (item: BoardFeedItem) => Promise<void>
  read: (item: BoardFeedItem) => Promise<void>
  readNotes: (notes: readonly BoardFeedItem[]) => Promise<InboxNotesReadFailure>
  /** Deletes the Inbox entries only. */
  deleteArchived: InboxArchiveDeleter
  answerBot: (item: BotFeedItem, text: string) => Promise<void>
  cancelBot: (item: BotFeedItem) => Promise<void>
}

// The bot may ask again on the same item without changing its status, so its items are read again.
const botItemsChanged = ({ bot }: BotFeedItem): void =>
  emitBotsChangedWindowEvent(bot.hostId, { botIds: [bot.id], kinds: ['items'] })

export function inboxOwnerActions(t: Translate): InboxOwnerActions {
  const settle =
    (item: BoardFeedItem) =>
    (entry: BoardFeedItem['entry']): void =>
      settleInboxBoardEntry(item.host.hostId, entry)
  return {
    answer: (item, text) =>
      answerQuestion(item.host.target, item.entry.id, text).then(settle(item)),
    dismiss: (item) => dismissQuestion(item.host.target, item.entry.id).then(settle(item)),
    read: (item) => markNoteRead(item.host.target, item.entry.id).then(settle(item)),
    readNotes: async (notes) => {
      const { done, failed } = await onEachBoardHost(groupByBoardHost(notes), markNotesRead)
      done.forEach(({ host, value }) =>
        value.forEach((note) => settleInboxBoardEntry(host.hostId, note))
      )
      return failed.length > 0
        ? {
            text: boardHostFailureText(failed),
            hostIds: new Set(failed.map(({ host }) => host.hostId))
          }
        : null
    },
    deleteArchived: async (items) => {
      const { done, failed } = await onEachBoardHost(groupByBoardHost(items), deleteArchivedEntries)
      if (failed.length > 0) {
        toast.error(t('sessionQuestions.archiveDeleteFailed', 'Could not delete from the Inbox.'), {
          description: boardHostFailureText(failed)
        })
      }
      const deleted = new Set(done.map(({ host }) => host.hostId))
      return items.filter((item) => deleted.has(item.host.hostId)).map((item) => item.key)
    },
    answerBot: (item, text) =>
      commentOnBotItem(
        item.bot,
        item.item.uid,
        text,
        [],
        undefined,
        item.item.waitingAsk ?? item.item.question?.eventId
      ).then(
        () => botItemsChanged(item),
        (failure: unknown) => {
          // A newer question replaced this one: read it.
          if (isBotItemReplacedError(failure)) {
            botItemsChanged(item)
          }
          throw failure
        }
      ),
    cancelBot: (item) =>
      setBotItemsStatus(item.bot, [item.item.uid], 'canceled').then(() => botItemsChanged(item))
  }
}
