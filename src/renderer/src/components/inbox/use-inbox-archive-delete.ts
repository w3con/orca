import { useState } from 'react'
import type { InboxEntryFeedItem } from './all-owner-feed-items'

/** Deletes archived Inbox entries; resolves with the keys of those now gone, which a refusing host's are not. */
export type InboxArchiveDeleter = (
  items: readonly InboxEntryFeedItem[]
) => Promise<readonly string[]>

/** Deleting archived Inbox entries from either page, held once for both, by item key (an entry id names it only
 *  on its host): keys deleting now, and keys gone until the re-read without them lands. */
export type InboxArchiveDeletes = {
  deleting: ReadonlySet<string>
  gone: ReadonlySet<string>
  remove: (keys: readonly string[]) => void
  /** A source's archived entry keys still here, hidden sources too. */
  idsOf: (sourceKey: string) => readonly string[]
}

export function useInboxArchiveDelete(
  archiveAll: readonly InboxEntryFeedItem[],
  onDelete: InboxArchiveDeleter
): InboxArchiveDeletes {
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set())
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const remove = (keys: readonly string[]): void => {
    const items = archiveAll.filter((item) => keys.includes(item.key))
    setDeleting((held) => new Set([...held, ...keys]))
    void onDelete(items).then((deleted) => {
      setGone((held) => new Set([...held, ...deleted]))
      setDeleting((held) => new Set([...held].filter((key) => !keys.includes(key))))
    })
  }
  const idsOf = (sourceKey: string): readonly string[] =>
    archiveAll
      .filter((item) => item.source.key === sourceKey && !gone.has(item.key))
      .map((item) => item.key)
  return { deleting, gone, remove, idsOf }
}
