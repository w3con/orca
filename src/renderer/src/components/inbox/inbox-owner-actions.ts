// Everything the owner does from the Inbox, sent to this computer's runtime or to the bot's host; an inbox
// entry dealt with moves into the archive at once, ahead of the next read.
import { toast } from 'sonner'
import type { Translate } from '@/i18n/use-translate'
import { emitBotsChangedWindowEvent } from '@/lib/bots-changed-window-event'
import { emitOwnerInboxChangedWindowEvent } from '@/lib/owner-inbox-changed-window-event'
import { ANY_WORKSPACE_CHANGE } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { setBotItemsStatus } from '../bots/items/bot-item-bulk-writes'
import { commentOnBotItem } from '../bots/items/use-bot-items'
import type { InboxEntryFeedItem, BotFeedItem } from './all-owner-feed-items'
import { isBotItemReplacedError } from './BotNeedsYouItemCard'
import { settleInboxEntry } from './inbox-entry-store'
import {
  answerQuestion,
  deleteArchivedEntries,
  dismissQuestion,
  markNoteRead,
  markNotesRead,
  questionRefusalCode
} from './inbox-owner-calls'
import type { InboxArchiveDeleter } from './use-inbox-archive-delete'

export type InboxOwnerActions = {
  answer: (item: InboxEntryFeedItem, text: string) => Promise<void>
  dismiss: (item: InboxEntryFeedItem) => Promise<void>
  read: (item: InboxEntryFeedItem) => Promise<void>
  /** Rejects with the host's refusal, when it refuses. */
  readNotes: (notes: readonly InboxEntryFeedItem[]) => Promise<void>
  /** Deletes the Inbox entries only. */
  deleteArchived: InboxArchiveDeleter
  answerBot: (item: BotFeedItem, text: string) => Promise<void>
  cancelBot: (item: BotFeedItem) => Promise<void>
}

// The bot may ask again on the same item without changing its status, so its items are read again.
const botItemsChanged = ({ bot }: BotFeedItem): void =>
  emitBotsChangedWindowEvent(bot.hostId, { botIds: [bot.id], kinds: ['items'] })

// A question the agent reworded is read again, so the card shows what the owner now answers.
const rereadIfChanged = (failure: unknown): never => {
  if (questionRefusalCode(failure) === 'question_changed') {
    emitOwnerInboxChangedWindowEvent(ANY_WORKSPACE_CHANGE)
  }
  throw failure
}

export function inboxOwnerActions(t: Translate): InboxOwnerActions {
  return {
    answer: ({ entry }, text) =>
      answerQuestion(entry.id, entry.revision, text).then(settleInboxEntry).catch(rereadIfChanged),
    dismiss: ({ entry }) =>
      dismissQuestion(entry.id, entry.revision).then(settleInboxEntry).catch(rereadIfChanged),
    read: ({ entry }) => markNoteRead(entry.id).then(settleInboxEntry),
    readNotes: async (notes) => {
      const read = await markNotesRead(notes.map(({ entry }) => entry.id))
      read.forEach(settleInboxEntry)
    },
    deleteArchived: async (items) => {
      try {
        await deleteArchivedEntries(items.map(({ entry }) => entry.id))
      } catch (failure) {
        toast.error(t('inbox.archiveDeleteFailed', 'Could not delete from the Inbox.'), {
          description: failure instanceof Error ? failure.message : String(failure)
        })
        return []
      }
      return items.map((item) => item.key)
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
