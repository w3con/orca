// What waits in this computer's owner inbox, counted by source, for the Inbox tab's badge: the host publishes
// the counts, so no entry with its body is read while the panel is closed.
import { useSyncExternalStore } from 'react'
import type {
  OwnerInboxOpenCount,
  OwnerInboxOpenCounts
} from '../../../../shared/owner-inbox/owner-inbox-open-counts'
import { createOwnerInboxRead } from './owner-inbox-read'

export type InboxOpenCounts = {
  groups: readonly OwnerInboxOpenCount[]
  /** A chat's first session for each session a /clear moved past it. */
  chatRoots: Readonly<Record<string, string>>
}

const EMPTY: InboxOpenCounts = { groups: [], chatRoots: {} }
const listeners = new Set<() => void>()
let counts: InboxOpenCounts = EMPTY

const read = createOwnerInboxRead<OwnerInboxOpenCounts>({
  method: 'inbox.owner.counts',
  params: () => ({}),
  onChange: publish
})

function publish(): void {
  const held = read.value()
  counts = listeners.size > 0 && held ? { groups: held.groups, chatRoots: held.chatRoots } : EMPTY
  listeners.forEach((listener) => listener())
}

function subscribeInboxOpenCounts(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    read.start()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      read.stop()
      counts = EMPTY
    }
  }
}

const readInboxOpenCounts = (): InboxOpenCounts => counts

/** The open entries by source, read while any reader holds them. */
export function useInboxOpenCounts(): InboxOpenCounts {
  return useSyncExternalStore(subscribeInboxOpenCounts, readInboxOpenCounts, readInboxOpenCounts)
}
