import { useCallback, useSyncExternalStore } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import type { Bot } from '../../../../shared/bot-types'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  hiddenInboxSources,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import { inboxStartLabel, selectInboxPlace, selectInboxSessionName } from './inbox-source-label'
import { cachedAnswer, keepAnswer, placeInputs } from './inbox-cached-selectors'
import { useAllWorkspacesBoard, type HostedBoardEntry } from './use-all-workspaces-board'
import { readBoardHostBots, useBotNeedsYouItems } from './use-bot-needs-you-items'
import { useSessionBoardHosts } from './session-board-hosts'
import {
  boardItemKey,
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
  settle: (hostId: ExecutionHostId, entry: SessionBoardEntry) => void
}

const NO_BOTS: readonly Bot[] = []

/** Every bot the board hosts list, each carrying its host. */
export function useBoardHostBots(): readonly Bot[] {
  const hosts = useSessionBoardHosts()
  const read = useCallback(() => readBoardHostBots(hosts), [hosts])
  return useSyncExternalStore(subscribeToBotChanges, read, () => NO_BOTS)
}

// This app's own entries name places as before; a server's pick its own among same-id workspaces.
const placeKey = (hostId: string, worktreeId: string): string => `${hostId}\0${worktreeId}`

function placesAnswer(state: AppState, refs: readonly [ExecutionHostId, string][]): string {
  return JSON.stringify(
    refs.map(([hostId, id]) => [
      placeKey(hostId, id),
      selectInboxPlace(state, id, hostId === LOCAL_EXECUTION_HOST_ID ? undefined : hostId)
    ])
  )
}

function namesAnswer(
  state: AppState,
  refs: readonly [string, ExecutionHostId, string | null, string | null, string | null][]
): string {
  return JSON.stringify(
    refs.map(([id, hostId, worktreeId, paneKey, orcaSessionId]) => [
      id,
      selectInboxSessionName(state, { worktreeId, paneKey, orcaSessionId }, hostId)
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
  const hosts = useSessionBoardHosts()
  const board = useAllWorkspacesBoard(enabled, archiveLimit)
  const botEntries = useBotNeedsYouItems(hosts, enabled)
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const ready = useAppStore((state) => state.workspaceSessionReady)
  const hostBots = useBoardHostBots()
  const entries = [...board.entries, ...board.archive]
  // Built as a fresh string so the compiler knows nothing later can change it.
  const idsKey = `${JSON.stringify([
    ...new Map(
      entries.flatMap(({ host, entry }) =>
        entry.worktreeId
          ? [[placeKey(host.hostId, entry.worktreeId), [host.hostId, entry.worktreeId]] as const]
          : []
      )
    ).values()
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
      ? entries.map(({ host, entry }) => [
          boardItemKey(host.hostId, entry.id),
          host.hostId,
          entry.worktreeId,
          entry.paneKey,
          entry.orcaSessionId
        ])
      : []
  )}`
  const namesKey = useAppStore(
    useCallback(
      (state: AppState) => {
        const key = `names\n${refsKey}`
        const inputs = [state.unifiedTabsByWorktree, ...placeInputs(state)]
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
  const homeBot = (worktreeId: string, hostId: ExecutionHostId) =>
    botOfHomeWorkspace(
      hostBots.filter((bot) => bot.hostId === hostId),
      worktreeId
    )
  const lookup = {
    level: filter.level,
    place: (worktreeId: string, hostId: ExecutionHostId) =>
      places.get(placeKey(hostId, worktreeId)) ?? null,
    homeBot,
    sessionName: (entry: SessionBoardEntry, hostId: ExecutionHostId) =>
      names.get(boardItemKey(hostId, entry.id)) ?? null,
    chatRoot: (sessionId: string) => board.chatRoots[sessionId] ?? sessionId,
    chat: (chatRoot: string) => board.chats[chatRoot] ?? null,
    startLabel: inboxStartLabel,
    noWorkspaceLabel: t('sessionQuestions.noWorkspace', 'No workspace')
  }
  const placed = ({ host, entry }: HostedBoardEntry): boolean =>
    ready ||
    !entry.worktreeId ||
    places.get(placeKey(host.hostId, entry.worktreeId)) != null ||
    homeBot(entry.worktreeId, host.hostId) !== null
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
