// Everything the owner does from the Inbox, sent to this computer's runtime; an entry dealt with moves into
// the archive at once, ahead of the next read.
import { toast } from 'sonner'
import type { Translate } from '@/i18n/use-translate'
import { emitOwnerInboxChangedWindowEvent } from '@/lib/owner-inbox-changed-window-event'
import { ANY_WORKSPACE_CHANGE } from '../../../../shared/owner-inbox/owner-inbox-entry'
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
import type { InboxFeedItem } from './use-inbox-feed'

export type InboxOwnerActions = {
  answer: (item: InboxFeedItem, text: string) => Promise<void>
  dismiss: (item: InboxFeedItem) => Promise<void>
  read: (item: InboxFeedItem) => Promise<void>
  /** Rejects with the host's refusal, when it refuses. */
  readNotes: (notes: readonly InboxFeedItem[]) => Promise<void>
  /** Deletes the Inbox entries only. */
  deleteArchived: InboxArchiveDeleter
}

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
    }
  }
}
