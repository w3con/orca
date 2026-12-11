import { useCallback, useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  SessionBoardEntry,
  SessionBoardOwnerList
} from '../../../../shared/session-board/session-board-entry'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

/** All open board entries across every local workspace, for the "All" feed. */
export type AllWorkspacesBoard = {
  loaded: boolean
  entries: readonly SessionBoardEntry[]
  settle: (entry: SessionBoardEntry) => void
}

export function useAllWorkspacesBoard(): AllWorkspacesBoard {
  const [state, setState] = useState<{ loaded: boolean; entries: readonly SessionBoardEntry[] }>({
    loaded: false,
    entries: []
  })

  useEffect(() => {
    let live = true
    let latest = 0
    const load = (): void => {
      latest += 1
      const mine = latest
      void callRuntimeRpc<SessionBoardOwnerList>(
        LOCAL_TARGET,
        'board.owner.list',
        { feedOnly: true },
        { background: true }
      )
        .then((result) => {
          if (live && mine === latest) {
            setState({ loaded: true, entries: result.feed })
          }
        })
        .catch((error) => console.warn('Failed to read all-workspaces board:', error))
    }
    load()
    const stop = onSessionBoardChanged(load, LOCAL_EXECUTION_HOST_ID)
    return () => {
      live = false
      stop()
    }
  }, [])

  const settle = useCallback(
    (entry: SessionBoardEntry) =>
      setState((prev) => ({ ...prev, entries: prev.entries.filter((e) => e.id !== entry.id) })),
    []
  )

  return { loaded: state.loaded, entries: state.entries, settle }
}
