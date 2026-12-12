import { useState } from 'react'
import type { BoardFeedItem } from './all-owner-feed-items'

/** Deleting archived Inbox entries from either page: ids deleting now, and ids gone until the re-read without them lands. */
export function useInboxArchiveDelete(
  archiveAll: readonly BoardFeedItem[],
  /** Deletes the Inbox entries only; resolves true once they are gone. */
  onDelete: (ids: readonly string[]) => Promise<boolean>
): {
  deleting: ReadonlySet<string>
  gone: ReadonlySet<string>
  remove: (ids: readonly string[]) => void
  /** A source's archived entries still here, hidden sources too. */
  idsOf: (sourceKey: string) => readonly string[]
} {
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set())
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const remove = (ids: readonly string[]): void => {
    setDeleting((held) => new Set([...held, ...ids]))
    void onDelete(ids).then((deleted) => {
      if (deleted) {
        setGone((held) => new Set([...held, ...ids]))
      }
      setDeleting((held) => new Set([...held].filter((id) => !ids.includes(id))))
    })
  }
  const idsOf = (sourceKey: string): readonly string[] =>
    archiveAll
      .filter((item) => item.source.key === sourceKey && !gone.has(item.entry.id))
      .map((item) => item.entry.id)
  return { deleting, gone, remove, idsOf }
}
