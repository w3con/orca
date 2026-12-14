// Every inbox host's owner inbox, read once for every reader (the Inbox tab's count, the open panel): one read
// at a time per host, asks during it joined into one more after it, re-read on the host's inbox notices.
import { useEffect, useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { onOwnerInboxChanged } from '@/lib/owner-inbox-changed-window-event'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type {
  OwnerInboxChat,
  OwnerInboxEntry,
  OwnerInboxList
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import { readInboxHosts, subscribeInboxHosts, type InboxHost } from './inbox-hosts'
import { archivedAt } from './InboxArchiveCard'

/** A inbox entry with the computer whose inbox holds it: ids are that inbox's own, so never a bare id. */
export type HostedInboxEntry = { host: InboxHost; entry: OwnerInboxEntry }

/** The inbox of every workspace on every inbox host: open entries, and the archive newest first. */
export type InboxEntries = {
  /** False until this app's own first read answers or fails; a server's read joins when it lands. */
  loaded: boolean
  /** This app's own last finished read included the archive. */
  archiveLoaded: boolean
  entries: readonly HostedInboxEntry[]
  archive: readonly HostedInboxEntry[]
  archiveTruncated: boolean
  /** A chat's first session for each session a /clear moved past it. */
  chatRoots: Readonly<Record<string, string>>
  /** Each chat's name and start, by its first session. */
  chats: Readonly<Record<string, OwnerInboxChat>>
}

type HostRead = {
  host: InboxHost
  /** The archive limit of the last read that finished, answered or failed; null before one has. */
  finishedAt: number | null
  list: OwnerInboxList | null
  reading: boolean
  again: boolean
  stopNotices: () => void
}

const EMPTY: InboxEntries = {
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
let inbox: InboxEntries = EMPTY
let stopHosts: (() => void) | null = null

const archiveLimit = (): number => Math.max(0, ...archiveWants.values())

function settled(list: OwnerInboxList, entry: OwnerInboxEntry): OwnerInboxList {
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

function build(): InboxEntries {
  const limit = archiveLimit()
  const held = readInboxHosts().flatMap((host) => {
    const read = reads.get(host.hostId)
    return read?.list ? [{ host, list: read.list }] : []
  })
  // Each host's archive merged newest first, cut to one page across them.
  const archive = held
    .flatMap(({ host, list }) => list.archive.map((entry) => ({ host, entry })))
    .sort((a, b) => archivedAt(b.entry) - archivedAt(a.entry))
  // Session ids are random per chat, so the hosts' maps never clash.
  const chatRoots: Record<string, string> = {}
  const chats: Record<string, OwnerInboxChat> = {}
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
  inbox = listeners.size > 0 ? build() : EMPTY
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
  void callRuntimeRpc<OwnerInboxList>(
    read.host.target,
    'inbox.owner.list',
    { archiveLimit: limit },
    { background: true }
  )
    .then((list) => {
      // A notice during the read means this answer may predate an owner action already settled.
      if (!read.again || read.list === null) {
        read.list = list
      }
    })
    .catch((error) => {
      console.warn(`Failed to read the owner inbox on ${read.host.hostId}:`, error)
    })
    .finally(() => {
      read.reading = false
      if (!live()) {
        return
      }
      const stale = read.again
      if (!stale || read.finishedAt === null) {
        // A failed read still lets the Inbox show what else it holds rather than nothing.
        read.finishedAt = limit
        publish()
      }
      if (stale) {
        readHost(read)
      }
    })
}

/** A host that joins the list is read and followed; one that leaves (offline, unpaired) takes its entries. */
function followHosts(): void {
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
    const read: HostRead = {
      host,
      finishedAt: null,
      list: null,
      reading: false,
      again: false,
      stopNotices: () => {}
    }
    reads.set(host.hostId, read)
    read.stopNotices = onOwnerInboxChanged(() => readHost(read), host.hostId)
    readHost(read)
  }
  publish()
}

function subscribeInboxEntries(listener: () => void): () => void {
  listeners.add(listener)
  if (!stopHosts) {
    stopHosts = subscribeInboxHosts(followHosts)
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
      inbox = EMPTY
    }
  }
}

const readInboxEntries = (): InboxEntries => inbox

/** Wants archived entries up to `limit` read with every host's inbox, until released. A release reads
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
export function settleInboxEntry(hostId: ExecutionHostId, entry: OwnerInboxEntry): void {
  const read = reads.get(hostId)
  if (read?.list) {
    read.list = settled(read.list, entry)
    publish()
  }
}

/** The inbox of every inbox host, read while any reader holds it. `archiveLimit`: archived entries this
 *  reader shows, 0 for the feed alone. */
export function useInboxEntries(archiveLimit: number): InboxEntries {
  // Wanted before the first subscription reads, so a reader's first read already holds its archive.
  useEffect(() => (archiveLimit > 0 ? wantInboxArchive(archiveLimit) : undefined), [archiveLimit])
  return useSyncExternalStore(subscribeInboxEntries, readInboxEntries, readInboxEntries)
}
