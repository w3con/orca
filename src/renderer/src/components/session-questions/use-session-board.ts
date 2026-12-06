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
  /** Null while no session is focused. */
  focused: SessionBoardOwnerList | null
  workspace: readonly SessionBoardEntry[]
}

export type SessionBoard = {
  worktreeId: string | null
  target: RuntimeClientTarget | null
  focus: FocusedSession
  /** False until the first read of this workspace and session. */
  loaded: boolean
  focused: SessionBoardOwnerList | null
  /** Open entries of the workspace that belong to other sessions. */
  others: readonly SessionBoardEntry[]
  /** Moves an entry the owner just dealt with out of the lists, ahead of the next read. */
  settle: (entry: SessionBoardEntry) => void
}

/** The focused session's feed and archive, and the workspace's other open entries, read from the owning runtime. */
export function useSessionBoard(): SessionBoard {
  const { worktreeId, target, focus } = useSessionBoardTarget()
  const { paneKey, orcaSessionId } = focus
  const hasFocus = paneKey !== null || orcaSessionId !== null
  const [read, setRead] = useState<Read>({ key: '', focused: null, workspace: [] })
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
          ...(session.orcaSessionId ? { orcaSessionId: session.orcaSessionId } : {})
        },
        { background: true }
      )
    const load = (): void => {
      const mine = ++latest
      void Promise.all([list({}), hasFocus ? list({ paneKey, orcaSessionId }) : null])
        .then(([workspace, focused]) => {
          if (live && mine === latest) {
            setRead({ key, focused, workspace: workspace.feed })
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
        const own = previous.focused?.feed.some((held) => held.id === entry.id) ?? false
        const focused = previous.focused && {
          ...previous.focused,
          feed: previous.focused.feed.filter((held) => held.id !== entry.id),
          archive:
            own && entry.state !== 'open'
              ? [entry, ...previous.focused.archive]
              : previous.focused.archive
        }
        return {
          ...previous,
          focused,
          workspace: previous.workspace.filter((held) => held.id !== entry.id)
        }
      }),
    []
  )

  const loaded = target !== null && read.key === key
  const ownIds = new Set(loaded ? read.focused?.feed.map((entry) => entry.id) : [])
  return {
    worktreeId,
    target,
    focus,
    loaded,
    focused: loaded ? read.focused : null,
    others: loaded ? read.workspace.filter((entry) => !ownIds.has(entry.id)) : [],
    settle
  }
}
