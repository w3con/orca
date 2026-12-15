import { useState } from 'react'
import type { InboxEntryFeedItem } from './all-owner-feed-items'

/** Deletes archived Inbox entries; resolves with the keys of those now gone, none when the host refuses. */
export type InboxArchiveDeleter = (
  items: readonly InboxEntryFeedItem[]
) => Promise<readonly string[]>

/** Deleting archived Inbox entries, held for the page: keys deleting now, and keys gone until the re-read
 *  without them lands. */
export type InboxArchiveDeletes = {
  deleting: ReadonlySet<string>
  gone: ReadonlySet<string>
  remove: (keys: readonly string[]) => void
}

export function useInboxArchiveDelete(
  archive: readonly InboxEntryFeedItem[],
  onDelete: InboxArchiveDeleter
): InboxArchiveDeletes {
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set())
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const remove = (keys: readonly string[]): void => {
    const items = archive.filter((item) => keys.includes(item.key))
    setDeleting((held) => new Set([...held, ...keys]))
    void onDelete(items).then((deleted) => {
      setGone((held) => new Set([...held, ...deleted]))
      setDeleting((held) => new Set([...held].filter((key) => !keys.includes(key))))
    })
  }
  return { deleting, gone, remove }
}
