import { useCallback, useSyncExternalStore } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { readHostBots, subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import type { Bot } from '../../../../shared/bot-types'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  hiddenInboxSources,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import { selectInboxPlace, selectInboxSessionName } from './inbox-source-label'
import { useAllWorkspacesBoard } from './use-all-workspaces-board'
import { useBotNeedsYouItems } from './use-bot-needs-you-items'
import {
  buildAllFeedItems,
  buildBoardFeedItems,
  inboxFeedContent,
  type InboxFeedContent,
  type InboxPlace
} from './all-owner-feed-items'

/** What the Inbox shows at the chosen level, with the board's own state. */
export type InboxFeed = InboxFeedContent & {
  loaded: boolean
  level: InboxSourceLevel
  archiveTruncated: boolean
  settle: (entry: SessionBoardEntry) => void
}

const NO_BOTS: readonly Bot[] = []
const readLocalBots = (): readonly Bot[] => readHostBots(LOCAL_EXECUTION_HOST_ID)

/** `enabled`: false reads nothing, for the tab badge while no source is hidden. */
export function useInboxFeed(enabled = true): InboxFeed {
  const t = useTranslate()
  const board = useAllWorkspacesBoard(enabled)
  const botEntries = useBotNeedsYouItems(enabled)
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const localBots = useSyncExternalStore(subscribeToBotChanges, readLocalBots, () => NO_BOTS)
  const entries = [...board.entries, ...board.archive]
  const idsKey = JSON.stringify([
    ...new Set(entries.flatMap((entry) => (entry.worktreeId ? [entry.worktreeId] : [])))
  ])
  // Strings in and out: a fresh array or object from a selector would re-render forever.
  const placesKey = useAppStore(
    useCallback(
      (state) => {
        const ids: string[] = JSON.parse(idsKey)
        return JSON.stringify(ids.map((id) => [id, selectInboxPlace(state, id)]))
      },
      [idsKey]
    )
  )
  const refsKey = JSON.stringify(
    filter.level === 'agent'
      ? entries.map((entry) => [entry.id, entry.worktreeId, entry.paneKey, entry.orcaSessionId])
      : []
  )
  const namesKey = useAppStore(
    useCallback(
      (state) => {
        const refs: [string, string | null, string | null, string | null][] = JSON.parse(refsKey)
        return JSON.stringify(
          refs.map(([id, worktreeId, paneKey, orcaSessionId]) => [
            id,
            selectInboxSessionName(state, { worktreeId, paneKey, orcaSessionId })
          ])
        )
      },
      [refsKey]
    )
  )
  const places = new Map<string, InboxPlace | null>(JSON.parse(placesKey))
  const names = new Map<string, string | null>(JSON.parse(namesKey))
  const lookup = {
    level: filter.level,
    place: (worktreeId: string) => places.get(worktreeId) ?? null,
    homeBot: (worktreeId: string) => botOfHomeWorkspace(localBots, worktreeId),
    sessionName: (entry: SessionBoardEntry) => names.get(entry.id) ?? null,
    noWorkspaceLabel: t('sessionQuestions.noWorkspace', 'No workspace')
  }
  const items = buildAllFeedItems(
    buildBoardFeedItems(board.entries, lookup),
    botEntries,
    filter.level
  )
  const archive = buildBoardFeedItems(board.archive, lookup)
  return {
    ...inboxFeedContent(items, archive, hiddenInboxSources(filter)),
    loaded: board.loaded,
    level: filter.level,
    archiveTruncated: board.archiveTruncated,
    settle: board.settle
  }
}
