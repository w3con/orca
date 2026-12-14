// Every board host's session board, read once for every reader (the Inbox tab's count, the open panel): one read
// at a time per host, asks during it joined into one more after it, re-read on the host's board notices.
import { useEffect, useSyncExternalStore } from 'react'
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
import {
  readSessionBoardHosts,
  subscribeSessionBoardHosts,
  type SessionBoardHost
} from './session-board-hosts'
import { archivedAt } from './SessionBoardArchiveCard'

/** A board entry with the computer whose board holds it: ids are that board's own, so never a bare id. */
export type HostedBoardEntry = { host: SessionBoardHost; entry: SessionBoardEntry }

/** The board of every workspace on every board host: open entries, and the archive newest first. */
export type InboxBoard = {
  /** False until this app's own first read answers or fails; a server's read joins when it lands. */
  loaded: boolean
  /** This app's own last finished read included the archive. */
  archiveLoaded: boolean
  entries: readonly HostedBoardEntry[]
  archive: readonly HostedBoardEntry[]
  archiveTruncated: boolean
  /** A chat's first session for each session a /clear moved past it. */
  chatRoots: Readonly<Record<string, string>>
  /** Each chat's name and start, by its first session. */
  chats: Readonly<Record<string, SessionBoardChat>>
}

type HostRead = {
  host: SessionBoardHost
  /** The archive limit of the last read that finished, answered or failed; null before one has. */
  finishedAt: number | null
  list: SessionBoardOwnerList | null
  reading: boolean
  again: boolean
  stopNotices: () => void
}

const EMPTY: InboxBoard = {
  loaded: false,
  archiveLoaded: false,
  entries: [],
  archive: [],
  archiveTruncated: false,
  chatRoots: {},
  chats: {}
}

const reads = new Map<ExecutionHostId, HostRead>()
const listeners = new Set<() => void>()
// Each open reader's archive limit; reads ask for the largest.
const archiveWants = new Map<symbol, number>()
let board: InboxBoard = EMPTY
let stopHosts: (() => void) | null = null

const archiveLimit = (): number => Math.max(0, ...archiveWants.values())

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

function build(): InboxBoard {
  const limit = archiveLimit()
  const held = readSessionBoardHosts().flatMap((host) => {
    const read = reads.get(host.hostId)
    return read?.list ? [{ host, list: read.list }] : []
  })
  // Each host's archive merged newest first, cut to one page across them.
  const archive = held
    .flatMap(({ host, list }) => list.archive.map((entry) => ({ host, entry })))
    .sort((a, b) => archivedAt(b.entry) - archivedAt(a.entry))
  // Session ids are random per chat, so the hosts' maps never clash.
  const chatRoots: Record<string, string> = {}
  const chats: Record<string, SessionBoardChat> = {}
  for (const { list } of held) {
    Object.assign(chatRoots, list.chatRoots)
    Object.assign(chats, list.chats)
  }
  const local = reads.get(LOCAL_EXECUTION_HOST_ID)?.finishedAt ?? null
  return {
    loaded: local !== null,
    archiveLoaded: local !== null && local > 0,
    entries: held.flatMap(({ host, list }) => list.feed.map((entry) => ({ host, entry }))),
    archive: archive.slice(0, limit),
    archiveTruncated: archive.length > limit || held.some(({ list }) => list.archiveTruncated),
    chatRoots,
    chats
  }
}

function publish(): void {
  board = listeners.size > 0 ? build() : EMPTY
  listeners.forEach((listener) => listener())
}

function readHost(read: HostRead): void {
  if (read.reading) {
    read.again = true
    return
  }
  read.reading = true
  read.again = false
  const limit = archiveLimit()
  // A host gone from the list, or a store stopped meanwhile, takes nothing from a late answer.
  const live = (): boolean => reads.get(read.host.hostId) === read
  void callRuntimeRpc<SessionBoardOwnerList>(
    read.host.target,
    'board.owner.list',
    { archiveLimit: limit },
    { background: true }
  )
    .then((list) => {
      read.list = list
    })
    .catch((error) => {
      console.warn(`Failed to read the session board on ${read.host.hostId}:`, error)
    })
    .finally(() => {
      read.reading = false
      if (!live()) {
        return
      }
      // A failed read still lets the Inbox show what else it holds rather than nothing.
      read.finishedAt = limit
      publish()
      if (read.again) {
        readHost(read)
      }
    })
}

/** A host that joins the list is read and followed; one that leaves (offline, unpaired) takes its entries. */
function followHosts(): void {
  const hosts = readSessionBoardHosts()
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
    const read: HostRead = {
      host,
      finishedAt: null,
      list: null,
      reading: false,
      again: false,
      stopNotices: () => {}
    }
    reads.set(host.hostId, read)
    read.stopNotices = onSessionBoardChanged(() => readHost(read), host.hostId)
    readHost(read)
  }
  publish()
}

function subscribeInboxBoard(listener: () => void): () => void {
  listeners.add(listener)
  if (!stopHosts) {
    stopHosts = subscribeSessionBoardHosts(followHosts)
    followHosts()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      // A later reader starts unloaded rather than from an old read.
      stopHosts?.()
      stopHosts = null
      reads.forEach((read) => read.stopNotices())
      reads.clear()
      board = EMPTY
    }
  }
}

const readInboxBoard = (): InboxBoard => board

/** Wants archived entries up to `limit` read with every host's board, until released. A release reads
 *  nothing again: the next read asks for what is still wanted. */
function wantInboxArchive(limit: number): () => void {
  const key = Symbol('inbox-archive')
  const before = archiveLimit()
  archiveWants.set(key, limit)
  if (archiveLimit() > before) {
    reads.forEach(readHost)
  }
  if (listeners.size > 0) {
    publish()
  }
  return () => {
    archiveWants.delete(key)
  }
}

/** Moves an entry the owner just dealt with into its host's archive, ahead of the next read. */
export function settleInboxBoardEntry(hostId: ExecutionHostId, entry: SessionBoardEntry): void {
  const read = reads.get(hostId)
  if (read?.list) {
    read.list = settled(read.list, entry)
    publish()
  }
}

/** The board of every board host, read while any reader holds it. `archiveLimit`: archived entries this
 *  reader shows, 0 for the feed alone. */
export function useInboxBoard(archiveLimit: number): InboxBoard {
  // Wanted before the first subscription reads, so a reader's first read already holds its archive.
  useEffect(() => (archiveLimit > 0 ? wantInboxArchive(archiveLimit) : undefined), [archiveLimit])
  return useSyncExternalStore(subscribeInboxBoard, readInboxBoard, readInboxBoard)
}
