import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import { readBotItemsNeedingOwner, subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { SessionBoardCount } from '../../../../shared/session-board/session-board-entry'
import { hiddenInboxSources } from '../../../../shared/session-board/inbox-source-filter'
import { selectInboxHidesKnownSource } from './inbox-source-label'
import { cachedAnswer, keepAnswer, placeInputs } from './inbox-cached-selectors'
import { useBoardHostBots, useInboxFeed } from './use-inbox-feed'
import { readBoardHostBots } from './use-bot-needs-you-items'
import { useSessionBoardHosts, type SessionBoardHost } from './session-board-hosts'

const noBots = (): number => 0
const NO_TOTALS: ReadonlyMap<ExecutionHostId, number> = new Map()

/** Every board host's open questions and unread notes, and its bots' items marked "Needs you"; counted, not read. */
function useUnfilteredInboxCount(enabled: boolean): number {
  const hosts = useSessionBoardHosts()
  const [boardTotals, setBoardTotals] = useState(NO_TOTALS)
  const readBotTotal = useCallback(
    () =>
      readBoardHostBots(hosts).reduce((sum, bot) => sum + (readBotItemsNeedingOwner(bot) ?? 0), 0),
    [hosts]
  )
  const botTotal = useSyncExternalStore(subscribeToBotChanges, readBotTotal, noBots)

  useEffect(() => {
    if (!enabled) {
      return
    }
    // An offline host's count leaves with it.
    const listed = new Set(hosts.map((host) => host.hostId))
    setBoardTotals((held) => new Map([...held].filter(([hostId]) => listed.has(hostId))))
    let live = true
    const count = (host: SessionBoardHost): (() => void) => {
      let latest = 0
      const load = (): void => {
        latest += 1
        const mine = latest
        void callRuntimeRpc<SessionBoardCount>(
          host.target,
          'board.owner.count',
          {},
          { background: true }
        )
          .then((total) => {
            if (live && mine === latest) {
              setBoardTotals((held) =>
                new Map(held).set(host.hostId, total.openQuestions + total.unreadNotes)
              )
            }
          })
          .catch((error) =>
            console.warn(`Failed to count the session board on ${host.hostId}:`, error)
          )
      }
      load()
      return onSessionBoardChanged(load, host.hostId)
    }
    const stops = hosts.map(count)
    return () => {
      live = false
      stops.forEach((stop) => stop())
    }
  }, [enabled, hosts])

  let boardTotal = 0
  for (const host of hosts) {
    boardTotal += boardTotals.get(host.hostId) ?? 0
  }
  return boardTotal + botTotal
}

/** What the Inbox shows as waiting. While a known source is hidden it reads the feed (not the archive) to
 *  leave it out, keeping the last count until that read lands. */
export function useSessionBoardCount(): number {
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const bots = useBoardHostBots()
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
