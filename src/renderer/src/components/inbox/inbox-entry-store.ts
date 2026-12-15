// Every inbox host's owner inbox with its entries, read once for every reader of the open panel.
import { useEffect, useSyncExternalStore } from 'react'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type {
  OwnerInboxChat,
  OwnerInboxEntry,
  OwnerInboxList
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import { readInboxHosts, type InboxHost } from './inbox-hosts'
import { createInboxHostReads } from './inbox-host-reads'
import { archivedAt } from './InboxArchiveCard'

/** A inbox entry with the computer whose inbox holds it: ids are that inbox's own, so never a bare id. */
export type HostedInboxEntry = { host: InboxHost; entry: OwnerInboxEntry }

/** The inbox of every workspace on every inbox host: open entries, and the archive newest first. */
export type InboxEntries = {
  /** False until the first inbox host's read answers (this app's own, but in a paired web window its server's);
   *  another server's read joins when it lands. */
  loaded: boolean
  /** That host's latest read failed; with nothing loaded, what waits is unknown. */
  failed: boolean
  /** That host's held answer came from a read that included the archive. */
  archiveLoaded: boolean
  entries: readonly HostedInboxEntry[]
  archive: readonly HostedInboxEntry[]
  archiveTruncated: boolean
  /** A chat's first session for each session a /clear moved past it. */
  chatRoots: Readonly<Record<string, string>>
  /** Each chat's name and start, by its first session. */
  chats: Readonly<Record<string, OwnerInboxChat>>
}

const EMPTY: InboxEntries = {
  loaded: false,
  failed: false,
  archiveLoaded: false,
  entries: [],
  archive: [],
  archiveTruncated: false,
  chatRoots: {},
  chats: {}
}

const listeners = new Set<() => void>()
// Each open reader's archive limit; reads ask for the largest.
const archiveWants = new Map<symbol, number>()
let inbox: InboxEntries = EMPTY

const archiveLimit = (): number => Math.max(0, ...archiveWants.values())
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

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

const hostReads = createInboxHostReads<OwnerInboxList>({
  method: 'inbox.owner.list',
  params: () => ({ archiveLimit: archiveLimit() }),
  stamp: archiveLimit,
  onChange: publish
})
const reads = hostReads.reads

function build(): InboxEntries {
  const limit = archiveLimit()
  const hosts = readInboxHosts()
  const held = hosts.flatMap((host) => {
    const list = reads.get(host.hostId)?.value
    return list ? [{ host, list }] : []
  })
  // Each host's archive merged newest first, then by host and id, cut to one page across them.
  const archive = held
    .flatMap(({ host, list }) => list.archive.map((entry) => ({ host, entry })))
    .sort(
      (a, b) =>
        archivedAt(b.entry) - archivedAt(a.entry) ||
        compareText(a.host.hostId, b.host.hostId) ||
        compareText(a.entry.id, b.entry.id)
    )
  // Session ids are random per chat, so the hosts' maps never clash.
  const chatRoots: Record<string, string> = {}
  const chats: Record<string, OwnerInboxChat> = {}
  for (const { list } of held) {
    Object.assign(chatRoots, list.chatRoots)
    Object.assign(chats, list.chats)
  }
  // A paired web window has no host of its own: its server's read is the first. No host is an empty Inbox.
  const firstRead = hosts[0] ? reads.get(hosts[0].hostId) : undefined
  const first = firstRead?.loadedWith ?? null
  const none = hosts.length === 0
  return {
    loaded: none || first !== null,
    failed: firstRead?.failed === true,
    archiveLoaded: none || (first !== null && first > 0),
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

function subscribeInboxEntries(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    hostReads.start()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      // A later reader starts unloaded rather than from an old read.
      hostReads.stop()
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
    hostReads.readAll()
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
  if (read?.value) {
    read.value = settled(read.value, entry)
    publish()
  }
}

/** Reads every host's inbox again, as after a failed read. */
export const retryInboxEntries = (): void => hostReads.readAll()

/** The inbox of every inbox host, read while any reader holds it. `archiveLimit`: archived entries this
 *  reader shows, 0 for the feed alone. */
export function useInboxEntries(archiveLimit: number): InboxEntries {
  // Wanted before the first subscription reads, so a reader's first read already holds its archive.
  useEffect(() => (archiveLimit > 0 ? wantInboxArchive(archiveLimit) : undefined), [archiveLimit])
  return useSyncExternalStore(subscribeInboxEntries, readInboxEntries, readInboxEntries)
}
