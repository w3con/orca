// What waits for the owner, counted by the fields an Inbox source key is built from, so a badge reads this
// instead of every open entry with its body.
import type { OwnerInboxEntry } from './owner-inbox-entry'

/** The fields of an entry that name its source: its workspace and its session, or its pane when it has no session. */
export type OwnerInboxSourceFields = Pick<
  OwnerInboxEntry,
  'worktreeId' | 'paneKey' | 'orcaSessionId'
>

export type OwnerInboxOpenCount = OwnerInboxSourceFields & { count: number }

/** What `inbox.owner.counts` answers with: the open entries per source fields, and the chat roots of their sessions. */
export type OwnerInboxOpenCounts = {
  groups: OwnerInboxOpenCount[]
  chatRoots: Record<string, string>
}
