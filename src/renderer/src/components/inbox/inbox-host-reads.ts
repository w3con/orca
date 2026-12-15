// One read of every inbox host's owner inbox for a store: one read at a time per host, asks during it joined into
// one more after it, re-read on the host's inbox notices. A read sent before the host's event stream came
// back (the bot catalog's coming-back of the host) says nothing of it now, so its answer is dropped and the host
// is read again. A host whose read failed is tried again after a while; its last answer, if any, stays.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { botHostGeneration, onBotHostCameBack } from '@/lib/bot-host-link-read'
import { onOwnerInboxChanged } from '@/lib/owner-inbox-changed-window-event'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { readInboxHosts, subscribeInboxHosts, type InboxHost } from './inbox-hosts'

/** How long a read that failed waits before trying again. */
const RETRY_AFTER_MS = 10_000

export type InboxHostRead<T> = {
  host: InboxHost
  value: T | null
  /** What `stamp` said when the read behind the held answer was sent; null before one has landed. */
  loadedWith: number | null
  /** Whether the latest read failed. Before any answer has landed, nothing is known of this host. */
  failed: boolean
  reading: boolean
  again: boolean
  retryTimer: ReturnType<typeof setTimeout> | undefined
  stopNotices: () => void
}

export type InboxHostReads<T> = {
  reads: ReadonlyMap<ExecutionHostId, InboxHostRead<T>>
  /** Follows the inbox hosts: a host that joins is read, one that leaves takes its value. */
  start: () => void
  stop: () => void
  readAll: () => void
}

export function createInboxHostReads<T>(options: {
  method: string
  params: () => unknown
  /** What a read records as finished with, taken when it is sent. */
  stamp?: () => number
  /** Told whenever what the reads hold, or which hosts they hold, changes. */
  onChange: () => void
}): InboxHostReads<T> {
  const reads = new Map<ExecutionHostId, InboxHostRead<T>>()
  let stopHosts: (() => void) | null = null

  function readHost(read: InboxHostRead<T>): void {
    clearTimeout(read.retryTimer)
    if (read.reading) {
      read.again = true
      return
    }
    read.reading = true
    read.again = false
    const stamp = options.stamp?.() ?? 0
    const hostId = read.host.hostId
    const generation = botHostGeneration(hostId)
    // A host gone from the list, or a store stopped meanwhile, takes nothing from a late answer.
    const live = (): boolean => reads.get(read.host.hostId) === read
    let firstAnswer = false
    void callRuntimeRpc<T>(read.host.target, options.method, options.params(), {
      background: true
    })
      .then((value) => {
        // A notice during the read means this answer may predate a change already made.
        if (
          live() &&
          generation === botHostGeneration(hostId) &&
          (!read.again || read.value === null)
        ) {
          firstAnswer = read.loadedWith === null
          read.value = value
          read.loadedWith = stamp
          read.failed = false
        }
      })
      .catch((error) => {
        if (live()) {
          console.warn(`Failed to read the owner inbox on ${read.host.hostId}:`, error)
          read.failed = true
        }
      })
      .finally(() => {
        read.reading = false
        if (!live()) {
          return
        }
        const outdated = generation !== botHostGeneration(hostId)
        // With a read queued, only a first answer shows; a failure waits for the queued read to settle.
        if (!outdated && (!read.again || firstAnswer)) {
          options.onChange()
        }
        if (read.again || outdated) {
          readHost(read)
        } else if (read.failed) {
          read.retryTimer = setTimeout(() => readHost(read), RETRY_AFTER_MS)
        }
      })
  }

  function follow(): void {
    const hosts = readInboxHosts()
    const listed = new Set(hosts.map((host) => host.hostId))
    for (const [hostId, read] of reads) {
      if (!listed.has(hostId)) {
        read.stopNotices()
        reads.delete(hostId)
      }
    }
    for (const host of hosts) {
      const held = reads.get(host.hostId)
      if (held) {
        held.host = host
        continue
      }
      const read: InboxHostRead<T> = {
        host,
        value: null,
        loadedWith: null,
        failed: false,
        reading: false,
        again: false,
        retryTimer: undefined,
        stopNotices: () => {}
      }
      reads.set(host.hostId, read)
      const stopChanges = onOwnerInboxChanged(() => readHost(read), host.hostId)
      const stopCameBack = onBotHostCameBack((cameBackId) => {
        if (cameBackId === host.hostId) {
          readHost(read)
        }
      })
      read.stopNotices = () => {
        stopChanges()
        stopCameBack()
        clearTimeout(read.retryTimer)
      }
      readHost(read)
    }
    options.onChange()
  }

  return {
    reads,
    start: () => {
      stopHosts = subscribeInboxHosts(follow)
      follow()
    },
    stop: () => {
      stopHosts?.()
      stopHosts = null
      reads.forEach((read) => read.stopNotices())
      reads.clear()
    },
    readAll: () => reads.forEach(readHost)
  }
}
