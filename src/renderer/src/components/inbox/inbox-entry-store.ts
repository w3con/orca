// This computer's owner inbox with its entries, read once for every reader of the open panel.
import { useEffect, useSyncExternalStore } from 'react'
import type {
  OwnerInboxChat,
  OwnerInboxEntry,
  OwnerInboxList
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import { createOwnerInboxRead } from './owner-inbox-read'

/** The inbox of every workspace: open entries, and the archive newest first. */
export type InboxEntries = {
  /** False until a read answers. */
  loaded: boolean
  /** The latest read failed; with nothing loaded, what waits is unknown. */
  failed: boolean
  /** The last finished read included the archive. */
  archiveLoaded: boolean
  entries: readonly OwnerInboxEntry[]
  archive: readonly OwnerInboxEntry[]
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

function settled(list: OwnerInboxList, entry: OwnerInboxEntry): OwnerInboxList {
  const archive =
    entry.state === 'open'
      ? list.archive
      : [entry, ...list.archive.filter((kept) => kept.id !== entry.id)]
  return {
    ...list,
    feed: list.feed.filter((kept) => kept.id !== entry.id),
    archive: archive.slice(0, list.archiveLimit),
    archiveTruncated: list.archiveTruncated || archive.length > list.archiveLimit
  }
}

const read = createOwnerInboxRead<OwnerInboxList>({
  method: 'inbox.owner.list',
  params: () => ({ archiveLimit: archiveLimit() }),
  stamp: archiveLimit,
  onChange: publish
})

function build(): InboxEntries {
  const first = read.loadedWith()
  const held = read.value()
  return {
    loaded: first !== null,
    failed: read.failed(),
    archiveLoaded: first !== null && first > 0,
    entries: held?.feed ?? [],
    archive: held?.archive.slice(0, archiveLimit()) ?? [],
    archiveTruncated: held?.archiveTruncated ?? false,
    chatRoots: held?.chatRoots ?? {},
    chats: held?.chats ?? {}
  }
}

function publish(): void {
  inbox = listeners.size > 0 ? build() : EMPTY
  listeners.forEach((listener) => listener())
}

function subscribeInboxEntries(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    read.start()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      // A later reader starts unloaded rather than from an old read.
      read.stop()
      inbox = EMPTY
    }
  }
}

const readInboxEntries = (): InboxEntries => inbox

/** Wants archived entries up to `limit` read with the inbox, until released. A release reads nothing
 *  again: the next read asks for what is still wanted. */
function wantInboxArchive(limit: number): () => void {
  const key = Symbol('inbox-archive')
  const before = archiveLimit()
  archiveWants.set(key, limit)
  if (archiveLimit() > before) {
    read.retry()
  }
  if (listeners.size > 0) {
    publish()
  }
  return () => {
    archiveWants.delete(key)
  }
}

/** Moves an entry the owner just dealt with into the archive, ahead of the next read. */
export function settleInboxEntry(entry: OwnerInboxEntry): void {
  read.amend((held) => settled(held, entry))
  publish()
}

/** Reads the inbox again after a failed read. */
export const retryInboxEntries = (): void => read.retry()

/** The inbox, read while any reader holds it. `archiveLimit`: archived entries this reader shows, 0 for the
 *  feed alone. */
export function useInboxEntries(archiveLimit: number): InboxEntries {
  // Wanted before the first subscription reads, so a reader's first read already holds its archive.
  useEffect(() => (archiveLimit > 0 ? wantInboxArchive(archiveLimit) : undefined), [archiveLimit])
  return useSyncExternalStore(subscribeInboxEntries, readInboxEntries, readInboxEntries)
}
