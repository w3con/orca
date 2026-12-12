import { useCallback, useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  SessionBoardChat,
  SessionBoardEntry,
  SessionBoardOwnerList
} from '../../../../shared/session-board/session-board-entry'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

/** The board of every local workspace: open entries, and the archive newest first. */
export type AllWorkspacesBoard = {
  /** False until the first read answers or fails. */
  loaded: boolean
  entries: readonly SessionBoardEntry[]
  archive: readonly SessionBoardEntry[]
  archiveTruncated: boolean
  /** A chat's first session for each session a /clear moved past it. */
  chatRoots: Readonly<Record<string, string>>
  /** Each chat's name and start, by its first session. */
  chats: Readonly<Record<string, SessionBoardChat>>
  /** Moves an entry the owner just dealt with into the archive, ahead of the next read. */
  settle: (entry: SessionBoardEntry) => void
}

type Read = { loaded: boolean; list: SessionBoardOwnerList }

const NO_ROOTS: Readonly<Record<string, string>> = {}
const NO_CHATS: Readonly<Record<string, SessionBoardChat>> = {}

const NOT_READ: Read = {
  loaded: false,
  list: { feed: [], archive: [], archiveLimit: 0, archiveTruncated: false }
}

/** `enabled`: false reads nothing. `archiveLimit`: archived entries to read, 0 for the feed alone. */
export function useAllWorkspacesBoard(enabled: boolean, archiveLimit: number): AllWorkspacesBoard {
  const [read, setRead] = useState<Read>(NOT_READ)

  useEffect(() => {
    if (!enabled) {
      // A later enable starts unloaded rather than from an old read.
      setRead(NOT_READ)
      return
    }
    let live = true
    let latest = 0
    const load = (): void => {
      latest += 1
      const mine = latest
      void callRuntimeRpc<SessionBoardOwnerList>(
        LOCAL_TARGET,
        'board.owner.list',
        { archiveLimit },
        { background: true }
      )
        .then((list) => {
          if (live && mine === latest) {
            setRead({ loaded: true, list })
          }
        })
        .catch((error) => {
          console.warn('Failed to read the session board:', error)
          // Show what else the Inbox holds rather than nothing.
          if (live && mine === latest) {
            setRead((previous) => ({ ...previous, loaded: true }))
          }
        })
    }
    load()
    const stop = onSessionBoardChanged(load, LOCAL_EXECUTION_HOST_ID)
    return () => {
      live = false
      stop()
    }
  }, [enabled, archiveLimit])

  const settle = useCallback(
    (entry: SessionBoardEntry) =>
      setRead(({ loaded, list }) => {
        const archive =
          entry.state === 'open'
            ? list.archive
            : [entry, ...list.archive.filter((held) => held.id !== entry.id)]
        return {
          loaded,
          list: {
            ...list,
            feed: list.feed.filter((held) => held.id !== entry.id),
            archive: archive.slice(0, list.archiveLimit),
            archiveTruncated: list.archiveTruncated || archive.length > list.archiveLimit
          }
        }
      }),
    []
  )

  return {
    loaded: read.loaded,
    entries: read.list.feed,
    archive: read.list.archive,
    archiveTruncated: read.list.archiveTruncated,
    chatRoots: read.list.chatRoots ?? NO_ROOTS,
    chats: read.list.chats ?? NO_CHATS,
    settle
  }
}
