// Everything the owner does from the Inbox, sent to the host that holds the entry or runs the bot; an inbox
// entry dealt with moves into its host's archive at once, ahead of the next read.
import { toast } from 'sonner'
import type { Translate } from '@/i18n/use-translate'
import { emitBotsChangedWindowEvent } from '@/lib/bots-changed-window-event'
import { emitOwnerInboxChangedWindowEvent } from '@/lib/owner-inbox-changed-window-event'
import { ANY_WORKSPACE_CHANGE } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { setBotItemsStatus } from '../bots/items/bot-item-bulk-writes'
import { commentOnBotItem } from '../bots/items/use-bot-items'
import type { InboxEntryFeedItem, BotFeedItem } from './all-owner-feed-items'
import { isBotItemReplacedError } from './BotNeedsYouItemCard'
import type { InboxNotesReadFailure } from './InboxMarkAllRead'
import { settleInboxEntry } from './inbox-entry-store'
import {
  answerQuestion,
  inboxHostFailureText,
  deleteArchivedEntries,
  dismissQuestion,
  groupByInboxHost,
  markNoteRead,
  markNotesRead,
  onEachInboxHost,
  questionRefusalCode
} from './inbox-owner-calls'
import type { InboxArchiveDeleter } from './use-inbox-archive-delete'

export type InboxOwnerActions = {
  answer: (item: InboxEntryFeedItem, text: string) => Promise<void>
  dismiss: (item: InboxEntryFeedItem) => Promise<void>
  read: (item: InboxEntryFeedItem) => Promise<void>
  readNotes: (notes: readonly InboxEntryFeedItem[]) => Promise<InboxNotesReadFailure>
  /** Deletes the Inbox entries only. */
  deleteArchived: InboxArchiveDeleter
  answerBot: (item: BotFeedItem, text: string) => Promise<void>
  cancelBot: (item: BotFeedItem) => Promise<void>
}

// The bot may ask again on the same item without changing its status, so its items are read again.
const botItemsChanged = ({ bot }: BotFeedItem): void =>
  emitBotsChangedWindowEvent(bot.hostId, { botIds: [bot.id], kinds: ['items'] })

/** Tells the owner that some archived entries could not be deleted. */
export type InboxDeleteFailureNotice = (title: string, description: string) => void

const toastDeleteFailure: InboxDeleteFailureNotice = (title, description) =>
  toast.error(title, { description })

/** `notifyDeleteFailure`: where a refused delete is shown, by default a toast in this window. */
export function inboxOwnerActions(
  t: Translate,
  notifyDeleteFailure: InboxDeleteFailureNotice = toastDeleteFailure
): InboxOwnerActions {
  const settle =
    (item: InboxEntryFeedItem) =>
    (entry: InboxEntryFeedItem['entry']): void =>
      settleInboxEntry(item.host.hostId, entry)
  // A question the agent reworded is read again, so the card shows what the owner now answers.
  const rereadIfChanged =
    (item: InboxEntryFeedItem) =>
    (failure: unknown): never => {
      if (questionRefusalCode(failure) === 'question_changed') {
        emitOwnerInboxChangedWindowEvent(item.host.hostId, ANY_WORKSPACE_CHANGE)
      }
      throw failure
    }
  return {
    answer: (item, text) =>
      answerQuestion(item.host.target, item.entry.id, item.entry.revision, text)
        .then(settle(item))
        .catch(rereadIfChanged(item)),
    dismiss: (item) =>
      dismissQuestion(item.host.target, item.entry.id, item.entry.revision)
        .then(settle(item))
        .catch(rereadIfChanged(item)),
    read: (item) => markNoteRead(item.host.target, item.entry.id).then(settle(item)),
    readNotes: async (notes) => {
      const { done, failed } = await onEachInboxHost(groupByInboxHost(notes), markNotesRead)
      done.forEach(({ host, value }) =>
        value.forEach((note) => settleInboxEntry(host.hostId, note))
      )
      return failed.length > 0
        ? {
            text: inboxHostFailureText(failed),
            hostIds: new Set(failed.map(({ host }) => host.hostId))
          }
        : null
    },
    deleteArchived: async (items) => {
      const { done, failed } = await onEachInboxHost(groupByInboxHost(items), deleteArchivedEntries)
      if (failed.length > 0) {
        notifyDeleteFailure(
          t('inbox.archiveDeleteFailed', 'Could not delete from the Inbox.'),
          inboxHostFailureText(failed)
        )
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
