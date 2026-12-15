// What the Inbox shows, and its tab's count of what waits. The panel reads every entry and bot item; the tab
// only the counts each host publishes, so a closed Inbox loads no list.
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import {
  INBOX_PLACE_KEYS,
  selectInboxWorkspaceLabel,
  type InboxPlaceState
} from './inbox-source-label'
import { useInboxEntries } from './inbox-entry-store'
import { useInboxOpenCounts } from './inbox-open-counts-store'
import { useInboxBots, type InboxBots } from './inbox-bot-needs-you'
import {
  buildAllFeedItems,
  buildInboxEntryFeedItems,
  type FeedItem,
  type InboxEntryFeedItem
} from './all-owner-feed-items'

export type InboxFeed = {
  loaded: boolean
  /** The latest read failed; until something loads, what waits is unknown. */
  failed: boolean
  /** What waits, newest first. */
  items: readonly FeedItem[]
  /** What the owner dealt with, or an agent took back, newest first. */
  archive: readonly InboxEntryFeedItem[]
  archiveTruncated: boolean
}

const placeFields = (fields: InboxPlaceState): InboxPlaceState => fields

/** The Inbox panel's feed and archive; `archiveLimit`: archived entries to read. */
export function useInboxFeed(archiveLimit: number): InboxFeed {
  const t = useTranslate()
  const inbox = useInboxEntries(archiveLimit)
  const bots: InboxBots = useInboxBots(true)
  const state = useAppStoreFields(INBOX_PLACE_KEYS, placeFields)
  const noWorkspace = t('inbox.noWorkspace', 'No workspace')
  // A bot's home folder is the bot; any other workspace is named by its project and branch.
  const labelOf = ({ worktreeId }: { worktreeId: string | null }): string =>
    !worktreeId
      ? noWorkspace
      : (botOfHomeWorkspace(bots.all, worktreeId)?.name ??
        selectInboxWorkspaceLabel(state, worktreeId) ??
        getWorktreePathBasenameFromId(worktreeId) ??
        noWorkspace)
  return {
    loaded: inbox.loaded && (archiveLimit === 0 || inbox.archiveLoaded),
    failed: inbox.failed,
    items: buildAllFeedItems(
      buildInboxEntryFeedItems(inbox.entries, labelOf),
      bots.needsYou,
      (chatId) => inbox.chats[chatId] ?? null
    ),
    archive: buildInboxEntryFeedItems(inbox.archive, labelOf),
    archiveTruncated: inbox.archiveTruncated
  }
}

/** What the Inbox's tab counts as waiting: the host's published count of open entries, and each bot's published
 *  Needs you count. */
export function useInboxWaitingCount(): number {
  const entries = useInboxOpenCounts().groups.reduce((sum, { count }) => sum + count, 0)
  return useInboxBots(false).needsYou.reduce((sum, { count }) => sum + count, entries)
}
