import { useEffect, useState, useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import {
  readBotItemsNeedingOwner,
  readHostBots,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { useAppStore } from '@/store'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardCount } from '../../../../shared/session-board/session-board-entry'
import { useSessionBoardTarget } from './use-session-board-target'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

function readLocalBotNeedsYouTotal(): number {
  return readHostBots(LOCAL_EXECUTION_HOST_ID).reduce(
    (sum, bot) => sum + (readBotItemsNeedingOwner(bot) ?? 0),
    0
  )
}

function useWorkspaceCount(): number {
  const { worktreeId, target } = useSessionBoardTarget()
  const [read, setRead] = useState({ key: '', total: 0 })
  const key = `${target ? getRuntimeTargetHostId(target) : ''}|${worktreeId}`

  useEffect(() => {
    if (!target || !worktreeId) {
      return
    }
    let live = true
    let latest = 0
    const load = (): void => {
      latest += 1
      const mine = latest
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

const noopSubscribe =
  (_cb: () => void): (() => void) =>
  () => {}
const zeroSnapshot = (): number => 0

function useAllCount(enabled: boolean): number {
  const [boardTotal, setBoardTotal] = useState(0)
  const botTotal = useSyncExternalStore(
    enabled ? subscribeToBotChanges : noopSubscribe,
    enabled ? readLocalBotNeedsYouTotal : zeroSnapshot,
    zeroSnapshot
  )

  useEffect(() => {
    if (!enabled) {
      setBoardTotal(0)
      return
    }
    let live = true
    let latest = 0
    const load = (): void => {
      latest += 1
      const mine = latest
      void callRuntimeRpc<SessionBoardCount>(
        LOCAL_TARGET,
        'board.owner.count',
        {},
        { background: true }
      )
        .then((count) => {
          if (live && mine === latest) {
            setBoardTotal(count.openQuestions + count.unreadNotes)
          }
        })
        .catch((error) => console.warn('Failed to count all-workspaces board:', error))
    }
    load()
    const stop = onSessionBoardChanged(load, LOCAL_EXECUTION_HOST_ID)
    return () => {
      live = false
      stop()
    }
  }, [enabled])

  return enabled ? boardTotal + botTotal : 0
}

/** Questions waiting and notes unread: workspace total in "workspace" mode, all-local total in "all" mode. */
export function useSessionBoardCount(): number {
  const scope = useAppStore((state) => state.sessionBoardScope)
  const workspaceCount = useWorkspaceCount()
  const allCount = useAllCount(scope === 'all')
  return scope === 'all' ? allCount : workspaceCount
}
