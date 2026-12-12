import { useEffect, useState, useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import {
  readBotItemsNeedingOwner,
  readHostBots,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardCount } from '../../../../shared/session-board/session-board-entry'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

function readLocalBotNeedsYouTotal(): number {
  return readHostBots(LOCAL_EXECUTION_HOST_ID).reduce(
    (sum, bot) => sum + (readBotItemsNeedingOwner(bot) ?? 0),
    0
  )
}

const noBots = (): number => 0

/** What the Inbox shows as waiting: every local workspace's open questions and unread notes, and local bot items marked "Needs you". */
export function useSessionBoardCount(): number {
  const [boardTotal, setBoardTotal] = useState(0)
  const botTotal = useSyncExternalStore(subscribeToBotChanges, readLocalBotNeedsYouTotal, noBots)

  useEffect(() => {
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
        .catch((error) => console.warn('Failed to count the session board:', error))
    }
    load()
    const stop = onSessionBoardChanged(load, LOCAL_EXECUTION_HOST_ID)
    return () => {
      live = false
      stop()
    }
  }, [])

  return boardTotal + botTotal
}
