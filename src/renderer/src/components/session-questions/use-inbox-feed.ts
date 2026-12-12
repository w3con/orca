import { useCallback, useSyncExternalStore } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { readHostBots, subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import type { Bot } from '../../../../shared/bot-types'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  hiddenInboxSources,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import { inboxStartLabel, selectInboxPlace, selectInboxSessionName } from './inbox-source-label'
import { cachedAnswer, keepAnswer, placeInputs } from './inbox-cached-selectors'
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

export function useLocalBots(): readonly Bot[] {
  return useSyncExternalStore(subscribeToBotChanges, readLocalBots, () => NO_BOTS)
}

function placesAnswer(state: AppState, ids: readonly string[]): string {
  return JSON.stringify(ids.map((id) => [id, selectInboxPlace(state, id)]))
}

function namesAnswer(
  state: AppState,
  refs: readonly [string, string | null, string | null, string | null][]
): string {
  return JSON.stringify(
    refs.map(([id, worktreeId, paneKey, orcaSessionId]) => [
      id,
      selectInboxSessionName(state, { worktreeId, paneKey, orcaSessionId })
    ])
  )
}

/**
 * `enabled`: false reads nothing. `archiveLimit`: archived entries to read, 0 for none. Entries of a workspace
 * the store hasn't loaded yet wait for it, so a hidden project never flashes in.
 */
export function useInboxFeed({
  enabled = true,
  archiveLimit
}: {
  enabled?: boolean
  archiveLimit: number
}): InboxFeed {
  const t = useTranslate()
  const board = useAllWorkspacesBoard(enabled, archiveLimit)
  const botEntries = useBotNeedsYouItems(enabled)
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const ready = useAppStore((state) => state.workspaceSessionReady)
  const localBots = useLocalBots()
  const entries = [...board.entries, ...board.archive]
  // Built as a fresh string so the compiler knows nothing later can change it.
  const idsKey = `${JSON.stringify([
    ...new Set(entries.flatMap((entry) => (entry.worktreeId ? [entry.worktreeId] : [])))
  ])}`
  const placesKey = useAppStore(
    useCallback(
      (state: AppState) => {
        const key = `places\n${idsKey}`
        const inputs = placeInputs(state)
        return (
          cachedAnswer(key, inputs) ??
          keepAnswer(key, inputs, placesAnswer(state, JSON.parse(idsKey)))
        )
      },
      [idsKey]
    )
  )
  const refsKey = `${JSON.stringify(
    filter.level === 'agent'
      ? entries.map((entry) => [entry.id, entry.worktreeId, entry.paneKey, entry.orcaSessionId])
      : []
  )}`
  const namesKey = useAppStore(
    useCallback(
      (state: AppState) => {
        const key = `names\n${refsKey}`
        const inputs = [state.unifiedTabsByWorktree]
        return (
          cachedAnswer(key, inputs) ??
          keepAnswer(key, inputs, namesAnswer(state, JSON.parse(refsKey)))
        )
      },
      [refsKey]
    )
  )
  const places = new Map<string, InboxPlace | null>(JSON.parse(placesKey))
  const names = new Map<string, string | null>(JSON.parse(namesKey))
  const homeBot = (worktreeId: string) => botOfHomeWorkspace(localBots, worktreeId)
  const lookup = {
    level: filter.level,
    place: (worktreeId: string) => places.get(worktreeId) ?? null,
    homeBot,
    sessionName: (entry: SessionBoardEntry) => names.get(entry.id) ?? null,
    chatRoot: (sessionId: string) => board.chatRoots[sessionId] ?? sessionId,
    chat: (chatRoot: string) => board.chats[chatRoot] ?? null,
    startLabel: inboxStartLabel,
    noWorkspaceLabel: t('sessionQuestions.noWorkspace', 'No workspace')
  }
  const placed = (entry: SessionBoardEntry): boolean =>
    ready ||
    !entry.worktreeId ||
    places.get(entry.worktreeId) != null ||
    homeBot(entry.worktreeId) !== null
  const items = buildAllFeedItems(
    buildBoardFeedItems(board.entries.filter(placed), lookup),
    botEntries,
    lookup
  )
  const archive = buildBoardFeedItems(board.archive.filter(placed), lookup)
  return {
    ...inboxFeedContent(items, archive, hiddenInboxSources(filter), inboxStartLabel),
    loaded: board.loaded,
    level: filter.level,
    archiveTruncated: board.archiveTruncated,
    settle: board.settle
  }
}
