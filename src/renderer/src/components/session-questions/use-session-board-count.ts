import { useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import type { SessionBoardCount } from '../../../../shared/session-board/session-board-entry'
import { useSessionBoardTarget } from './use-session-board-target'

/** Questions waiting and notes unread in the active workspace, for the tab's badge; 0 while it is not read. */
export function useSessionBoardCount(enabled: boolean): number {
  const { worktreeId, target } = useSessionBoardTarget(enabled)
  const [read, setRead] = useState({ key: '', total: 0 })
  const key = `${target ? getRuntimeTargetHostId(target) : ''}|${worktreeId}`

  useEffect(() => {
    if (!target || !worktreeId) {
      return
    }
    let live = true
    let latest = 0
    const load = (): void => {
      const mine = ++latest
      void callRuntimeRpc<SessionBoardCount>(
        target,
        'board.owner.count',
        { worktreeId },
        { background: true }
      )
        .then((count) => {
          if (live && mine === latest) {
            setRead({ key, total: count.openQuestions + count.unreadNotes })
          }
        })
        .catch((error) => console.warn('Failed to count the session board:', error))
    }
    load()
    const stop = onSessionBoardChanged((change) => {
      if (change.worktreeId === worktreeId) {
        load()
      }
    }, getRuntimeTargetHostId(target))
    return () => {
      live = false
      stop()
    }
  }, [target, worktreeId, key])

  return target && read.key === key ? read.total : 0
}
