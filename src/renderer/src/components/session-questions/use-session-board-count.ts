import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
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
import { hiddenInboxSources } from '../../../../shared/session-board/inbox-source-filter'
import { selectInboxHidesKnownSource } from './inbox-source-label'
import { cachedAnswer, keepAnswer, placeInputs } from './inbox-cached-selectors'
import { useInboxFeed, useLocalBots } from './use-inbox-feed'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

function readLocalBotNeedsYouTotal(): number {
  return readHostBots(LOCAL_EXECUTION_HOST_ID).reduce(
    (sum, bot) => sum + (readBotItemsNeedingOwner(bot) ?? 0),
    0
  )
}

const noBots = (): number => 0

/** Every local workspace's open questions and unread notes, and local bot items marked "Needs you"; counted, not read. */
function useUnfilteredInboxCount(enabled: boolean): number {
  const [boardTotal, setBoardTotal] = useState(0)
  const botTotal = useSyncExternalStore(subscribeToBotChanges, readLocalBotNeedsYouTotal, noBots)

  useEffect(() => {
    if (!enabled) {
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
        .catch((error) => console.warn('Failed to count the session board:', error))
    }
    load()
    const stop = onSessionBoardChanged(load, LOCAL_EXECUTION_HOST_ID)
    return () => {
      live = false
      stop()
    }
  }, [enabled])

  return boardTotal + botTotal
}

/** What the Inbox shows as waiting. While a known source is hidden it reads the feed (not the archive) to
 *  leave it out, keeping the last count until that read lands. */
export function useSessionBoardCount(): number {
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const bots = useLocalBots()
  const filtering =
    useAppStore(
      useCallback(
        (state: AppState) => {
          const inputs = [...placeInputs(state), state.workspaceSessionReady, bots, filter]
          const held = cachedAnswer('badge', inputs)
          if (held !== undefined) {
            return held
          }
          // Before the store knows its projects, any hidden key may match one.
          const hides =
            hiddenInboxSources(filter).size > 0 &&
            (!state.workspaceSessionReady || selectInboxHidesKnownSource(state, bots, filter))
          return keepAnswer('badge', inputs, String(hides))
        },
        [bots, filter]
      )
    ) === 'true'
  const total = useUnfilteredInboxCount(!filtering)
  const feed = useInboxFeed({ enabled: filtering, archiveLimit: 0 })
  return filtering && feed.loaded ? feed.items.length : total
}
