import { useCallback, useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  SessionBoardEntry,
  SessionBoardOwnerList
} from '../../../../shared/session-board/session-board-entry'
import { useSessionBoardTarget, type FocusedSession } from './use-session-board-target'

type Read = {
  key: string
  /** The focused session's open entries; null while no session is focused. */
  focusedFeed: readonly SessionBoardEntry[] | null
  workspace: SessionBoardOwnerList
}

const NO_WORKSPACE: SessionBoardOwnerList = {
  feed: [],
  archive: [],
  archiveLimit: 0,
  archiveTruncated: false
}

export type SessionBoard = {
  worktreeId: string | null
  target: RuntimeClientTarget | null
  focus: FocusedSession
  /** False until the first read of this workspace and session. */
  loaded: boolean
  /** The focused session's open entries; null when no agent session is focused. */
  focusedFeed: readonly SessionBoardEntry[] | null
  /** Open entries of the workspace that belong to other sessions. */
  others: readonly SessionBoardEntry[]
  /** What was dealt with or taken back in the whole workspace, newest first. */
  archive: readonly SessionBoardEntry[]
  archiveTruncated: boolean
  /** Moves an entry the owner just dealt with out of the lists, ahead of the next read. */
  settle: (entry: SessionBoardEntry) => void
}

/** The focused session's feed, the workspace's other open entries and its archive, read from the owning runtime. */
export function useSessionBoard(): SessionBoard {
  const { worktreeId, target, focus } = useSessionBoardTarget()
  const { paneKey, orcaSessionId } = focus
  const hasFocus = paneKey !== null || orcaSessionId !== null
  const [read, setRead] = useState<Read>({ key: '', focusedFeed: null, workspace: NO_WORKSPACE })
  const key = `${target ? getRuntimeTargetHostId(target) : ''}|${worktreeId}|${paneKey}|${orcaSessionId}`

  useEffect(() => {
    if (!target || !worktreeId) {
      return
    }
    let live = true
    let latest = 0
    const list = (session: Partial<FocusedSession>) =>
      callRuntimeRpc<SessionBoardOwnerList>(
        target,
        'board.owner.list',
        {
          worktreeId,
          ...(session.paneKey ? { paneKey: session.paneKey } : {}),
          ...(session.orcaSessionId ? { orcaSessionId: session.orcaSessionId } : {}),
          // The workspace's read carries the archive; the focused session's only splits the feed.
          ...(session.paneKey || session.orcaSessionId ? { feedOnly: true } : {})
        },
        { background: true }
      )
    const load = (): void => {
      latest += 1
      const mine = latest
      void Promise.all([list({}), hasFocus ? list({ paneKey, orcaSessionId }) : null])
        .then(([workspace, focused]) => {
          if (live && mine === latest) {
            setRead({ key, focusedFeed: focused?.feed ?? null, workspace })
          }
        })
        .catch((error) => console.warn('Failed to read the session board:', error))
    }
    load()
    const stop = onSessionBoardChanged((change) => {
      if (
        change.worktreeId === worktreeId ||
        (paneKey !== null && change.paneKey === paneKey) ||
        (orcaSessionId !== null && change.orcaSessionId === orcaSessionId)
      ) {
        load()
      }
    }, getRuntimeTargetHostId(target))
    return () => {
      live = false
      stop()
    }
  }, [target, worktreeId, paneKey, orcaSessionId, hasFocus, key])

  const settle = useCallback(
    (entry: SessionBoardEntry) =>
      setRead((previous) => {
        const { workspace } = previous
        const archive = entry.state === 'open' ? workspace.archive : [entry, ...workspace.archive]
        return {
          ...previous,
          focusedFeed: previous.focusedFeed?.filter((held) => held.id !== entry.id) ?? null,
          workspace: {
            ...workspace,
            feed: workspace.feed.filter((held) => held.id !== entry.id),
            archive: archive.slice(0, workspace.archiveLimit)
          }
        }
      }),
    []
  )

  const loaded = target !== null && read.key === key
  const ownIds = new Set(loaded ? read.focusedFeed?.map((entry) => entry.id) : [])
  const workspace = loaded ? read.workspace : NO_WORKSPACE
  return {
    worktreeId,
    target,
    focus,
    loaded,
    focusedFeed: loaded ? read.focusedFeed : null,
    others: workspace.feed.filter((entry) => !ownIds.has(entry.id)),
    archive: workspace.archive,
    archiveTruncated: workspace.archiveTruncated,
    settle
  }
}
