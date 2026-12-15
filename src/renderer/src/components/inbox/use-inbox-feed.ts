// What the Inbox shows, and its tab's count of what waits. The panel reads every entry; the tab only the
// counts the host publishes, so a closed Inbox loads no list.
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import {
  INBOX_PLACE_KEYS,
  selectInboxWorkspaceLabel,
  type InboxPlaceState
} from './inbox-source-label'
import { useInboxEntries } from './inbox-entry-store'
import { useInboxOpenCounts } from './inbox-open-counts-store'
import { archivedAt } from './InboxArchiveCard'

/** An entry as the Inbox lists it. */
export type InboxFeedItem = {
  key: string
  entry: OwnerInboxEntry
  /** The workspace the entry came from, as its card names its source. */
  label: string
  /** The time the Inbox orders it by. */
  sortAt: number
}

export type InboxFeed = {
  loaded: boolean
  /** The latest read failed; until something loads, what waits is unknown. */
  failed: boolean
  /** What waits, newest first. */
  items: readonly InboxFeedItem[]
  /** What the owner dealt with, or an agent took back, newest first. */
  archive: readonly InboxFeedItem[]
  archiveTruncated: boolean
}

const placeFields = (fields: InboxPlaceState): InboxPlaceState => fields

/** The Inbox panel's feed and archive; `archiveLimit`: archived entries to read. */
export function useInboxFeed(archiveLimit: number): InboxFeed {
  const t = useTranslate()
  const inbox = useInboxEntries(archiveLimit)
  const state = useAppStoreFields(INBOX_PLACE_KEYS, placeFields)
  const noWorkspace = t('inbox.noWorkspace', 'No workspace')
  const itemOf = (entry: OwnerInboxEntry, sortAt: number): InboxFeedItem => ({
    key: entry.id,
    entry,
    sortAt,
    label: entry.worktreeId
      ? (selectInboxWorkspaceLabel(state, entry.worktreeId) ??
        getWorktreePathBasenameFromId(entry.worktreeId) ??
        noWorkspace)
      : noWorkspace
  })
  return {
    loaded: inbox.loaded && (archiveLimit === 0 || inbox.archiveLoaded),
    failed: inbox.failed,
    items: inbox.entries.map((entry) => itemOf(entry, entry.createdAt)).sort(newestFirst),
    archive: inbox.archive.map((entry) => itemOf(entry, archivedAt(entry))),
    archiveTruncated: inbox.archiveTruncated
  }
}

const newestFirst = (a: InboxFeedItem, b: InboxFeedItem): number => b.sortAt - a.sortAt

/** What the Inbox's tab counts as waiting: the host's published count of open entries. */
export function useInboxWaitingCount(): number {
  return useInboxOpenCounts().groups.reduce((sum, { count }) => sum + count, 0)
}
