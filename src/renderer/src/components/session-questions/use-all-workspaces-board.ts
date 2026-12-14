import { useCallback, useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type {
  SessionBoardChat,
  SessionBoardEntry,
  SessionBoardOwnerList
} from '../../../../shared/session-board/session-board-entry'
import { useSessionBoardHosts, type SessionBoardHost } from './session-board-hosts'
import { archivedAt } from './SessionBoardArchiveCard'

/** A board entry with the computer whose board holds it: ids are that board's own, so never a bare id. */
export type HostedBoardEntry = { host: SessionBoardHost; entry: SessionBoardEntry }

/** The board of every workspace on every board host: open entries, and the archive newest first. */
export type AllWorkspacesBoard = {
  /** False until this app's own first read answers or fails; a server's read joins when it lands. */
  loaded: boolean
  entries: readonly HostedBoardEntry[]
  archive: readonly HostedBoardEntry[]
  archiveTruncated: boolean
  /** A chat's first session for each session a /clear moved past it. */
  chatRoots: Readonly<Record<string, string>>
  /** Each chat's name and start, by its first session. */
  chats: Readonly<Record<string, SessionBoardChat>>
  /** Moves an entry the owner just dealt with into its host's archive, ahead of the next read. */
  settle: (hostId: ExecutionHostId, entry: SessionBoardEntry) => void
}

type Read = { loaded: boolean; list: SessionBoardOwnerList }
type Reads = ReadonlyMap<ExecutionHostId, Read>

const NO_READS: Reads = new Map()
const NOT_READ: Read = {
  loaded: false,
  list: { feed: [], archive: [], archiveLimit: 0, archiveTruncated: false }
}

function settled(list: SessionBoardOwnerList, entry: SessionBoardEntry): SessionBoardOwnerList {
  const archive =
    entry.state === 'open'
      ? list.archive
      : [entry, ...list.archive.filter((held) => held.id !== entry.id)]
  return {
    ...list,
    feed: list.feed.filter((held) => held.id !== entry.id),
    archive: archive.slice(0, list.archiveLimit),
    archiveTruncated: list.archiveTruncated || archive.length > list.archiveLimit
  }
}

/** Each host's archive merged newest first, cut to one page across them. */
function mergedArchive(
  hosts: readonly SessionBoardHost[],
  reads: Reads,
  archiveLimit: number
): { archive: HostedBoardEntry[]; truncated: boolean } {
  const all = hosts
    .flatMap((host) =>
      (reads.get(host.hostId)?.list.archive ?? []).map((entry) => ({ host, entry }))
    )
    .sort((a, b) => archivedAt(b.entry) - archivedAt(a.entry))
  const truncated =
    all.length > archiveLimit ||
    hosts.some((host) => reads.get(host.hostId)?.list.archiveTruncated === true)
  return { archive: all.slice(0, archiveLimit), truncated }
}

/** `enabled`: false reads nothing. `archiveLimit`: archived entries to read, 0 for the feed alone. */
export function useAllWorkspacesBoard(enabled: boolean, archiveLimit: number): AllWorkspacesBoard {
  const hosts = useSessionBoardHosts()
  const [reads, setReads] = useState<Reads>(NO_READS)

  useEffect(() => {
    if (!enabled) {
      // A later enable starts unloaded rather than from an old read.
      setReads(NO_READS)
      return
    }
    // A host that left the list (offline, unpaired) takes its entries with it.
    const listed = new Set(hosts.map((host) => host.hostId))
    setReads((previous) => new Map([...previous].filter(([hostId]) => listed.has(hostId))))
    let live = true
    const stops = hosts.map((host) => {
      let latest = 0
      const load = (): void => {
        latest += 1
        const mine = latest
        const write = (next: (held: Read) => Read): void => {
          if (live && mine === latest) {
            setReads((previous) =>
              new Map(previous).set(host.hostId, next(previous.get(host.hostId) ?? NOT_READ))
            )
          }
        }
        void callRuntimeRpc<SessionBoardOwnerList>(
          host.target,
          'board.owner.list',
          { archiveLimit },
          { background: true }
        )
          .then((list) => write(() => ({ loaded: true, list })))
          .catch((error) => {
            console.warn(`Failed to read the session board on ${host.hostId}:`, error)
            // Show what else the Inbox holds rather than nothing.
            write((held) => ({ ...held, loaded: true }))
          })
      }
      load()
      return onSessionBoardChanged(load, host.hostId)
    })
    return () => {
      live = false
      stops.forEach((stop) => stop())
    }
  }, [enabled, archiveLimit, hosts])

  const settle = useCallback(
    (hostId: ExecutionHostId, entry: SessionBoardEntry) =>
      setReads((previous) => {
        const held = previous.get(hostId)
        return held
          ? new Map(previous).set(hostId, { ...held, list: settled(held.list, entry) })
          : previous
      }),
    []
  )

  const entries = hosts.flatMap((host) =>
    (reads.get(host.hostId)?.list.feed ?? []).map((entry) => ({ host, entry }))
  )
  const { archive, truncated } = mergedArchive(hosts, reads, archiveLimit)
  // Session ids are random per chat, so the hosts' maps never clash.
  const chatRoots: Record<string, string> = {}
  const chats: Record<string, SessionBoardChat> = {}
  for (const host of hosts) {
    const list = reads.get(host.hostId)?.list
    Object.assign(chatRoots, list?.chatRoots)
    Object.assign(chats, list?.chats)
  }
  return {
    loaded: reads.get(LOCAL_EXECUTION_HOST_ID)?.loaded === true,
    entries,
    archive,
    archiveTruncated: truncated,
    chatRoots,
    chats,
    settle
  }
}
