// What waits in every inbox host's owner inbox, counted by source, for the Inbox tab's badge: each host
// publishes the counts, so no entry with its body is read while the panel is closed.
import { useSyncExternalStore } from 'react'
import type {
  OwnerInboxOpenCounts,
  OwnerInboxSourceFields
} from '../../../../shared/owner-inbox/owner-inbox-open-counts'
import { readInboxHosts, type InboxHost } from './inbox-hosts'
import { createInboxHostReads } from './inbox-host-reads'

/** The open entries of one source on one host. */
export type HostedOpenCount = { host: InboxHost; entry: OwnerInboxSourceFields; count: number }

export type InboxOpenCounts = {
  groups: readonly HostedOpenCount[]
  /** A chat's first session for each session a /clear moved past it. */
  chatRoots: Readonly<Record<string, string>>
}

const EMPTY: InboxOpenCounts = { groups: [], chatRoots: {} }
const listeners = new Set<() => void>()
let counts: InboxOpenCounts = EMPTY

const hostReads = createInboxHostReads<OwnerInboxOpenCounts>({
  method: 'inbox.owner.counts',
  params: () => ({}),
  onChange: publish
})

function build(): InboxOpenCounts {
  const groups: HostedOpenCount[] = []
  const chatRoots: Record<string, string> = {}
  for (const host of readInboxHosts()) {
    const held = hostReads.reads.get(host.hostId)?.value
    if (held) {
      for (const { count, ...entry } of held.groups) {
        groups.push({ host, entry, count })
      }
      Object.assign(chatRoots, held.chatRoots)
    }
  }
  return { groups, chatRoots }
}

function publish(): void {
  counts = listeners.size > 0 ? build() : EMPTY
  listeners.forEach((listener) => listener())
}

function subscribeInboxOpenCounts(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    hostReads.start()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      hostReads.stop()
      counts = EMPTY
    }
  }
}

const readInboxOpenCounts = (): InboxOpenCounts => counts

/** The open entries of every inbox host by source, read while any reader holds them. */
export function useInboxOpenCounts(): InboxOpenCounts {
  return useSyncExternalStore(subscribeInboxOpenCounts, readInboxOpenCounts, readInboxOpenCounts)
}
