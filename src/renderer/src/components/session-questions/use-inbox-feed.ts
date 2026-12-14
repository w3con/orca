// What the Inbox shows, and its tab's count of what waits: both read from the one board and bot store, named
// at the chosen level, so the count is always the length of the feed the panel shows.
import { useShallow } from 'zustand/react/shallow'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  hiddenInboxSources,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import {
  inboxSessionName,
  inboxStartLabel,
  pickInboxPlaceState,
  selectInboxPlace,
  type InboxPlaceState
} from './inbox-source-label'
import { useInboxBoard, type HostedBoardEntry, type InboxBoard } from './inbox-board-store'
import { useInboxBots, type InboxBots } from './inbox-bot-needs-you'
import {
  boardItemKey,
  buildAllFeedItems,
  buildBoardFeedItems,
  inboxFeedContent,
  shownInboxItems,
  type BoardFeedItem,
  type FeedItem,
  type InboxFeedContent,
  type InboxPlace,
  type InboxSourceLookup
} from './all-owner-feed-items'

/** What the Inbox shows at the chosen level, with the board's own state. */
export type InboxFeed = InboxFeedContent & {
  loaded: boolean
  level: InboxSourceLevel
  archiveTruncated: boolean
  /** Every bot the board hosts list. */
  bots: InboxBots['all']
}

// This app's own entries name places as before; a server's pick its own among same-id workspaces.
const placeKey = (hostId: string, worktreeId: string): string => `${hostId}\0${worktreeId}`

/** The tab names of the entries' sessions, by item key; read at the Agent level only. Only the tabs of
 *  the entries' workspaces are selected, so another workspace's tabs never re-render the Inbox. */
function useSessionNames(
  entries: readonly HostedBoardEntry[],
  wanted: boolean,
  placeState: InboxPlaceState
): ReadonlyMap<string, string | null> {
  const worktreeIds = wanted
    ? [...new Set(entries.flatMap(({ entry }) => (entry.worktreeId ? [entry.worktreeId] : [])))]
    : []
  const tabs = useAppStore(
    useShallow((state) => worktreeIds.map((id) => state.unifiedTabsByWorktree[id]))
  )
  const tabsOf = new Map(worktreeIds.map((id, index) => [id, tabs[index]]))
  return new Map(
    (wanted ? entries : []).map(({ host, entry }) => [
      boardItemKey(host.hostId, entry.id),
      inboxSessionName(
        placeState,
        entry.worktreeId ? tabsOf.get(entry.worktreeId) : undefined,
        entry,
        host.hostId
      )
    ])
  )
}

type InboxItems = {
  board: InboxBoard
  bots: InboxBots
  level: InboxSourceLevel
  hidden: ReadonlySet<string>
  items: FeedItem[]
  archive: BoardFeedItem[]
}

/**
 * The feed and archive as items at the chosen level. `names`: name Agent-level sources by their tabs (only
 * labels, never keys, depend on them). Entries of a workspace the store hasn't loaded yet wait for it, so a
 * hidden project never flashes in.
 */
function useInboxItems(archiveLimit: number, names: boolean): InboxItems {
  const t = useTranslate()
  const board = useInboxBoard(archiveLimit)
  const bots = useInboxBots()
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const ready = useAppStore((state) => state.workspaceSessionReady)
  const placeState = useAppStore(useShallow(pickInboxPlaceState))
  const entries = [...board.entries, ...board.archive]
  const sessionNames = useSessionNames(entries, names && filter.level === 'agent', placeState)
  const places = new Map<string, InboxPlace | null>()
  for (const { host, entry } of entries) {
    const key = entry.worktreeId ? placeKey(host.hostId, entry.worktreeId) : null
    if (entry.worktreeId && key && !places.has(key)) {
      const hostId = host.hostId === LOCAL_EXECUTION_HOST_ID ? undefined : host.hostId
      places.set(key, selectInboxPlace(placeState, entry.worktreeId, hostId))
    }
  }
  const homeBot = (worktreeId: string, hostId: ExecutionHostId) =>
    botOfHomeWorkspace(
      bots.all.filter((bot) => bot.hostId === hostId),
      worktreeId
    )
  const lookup: InboxSourceLookup = {
    level: filter.level,
    place: (worktreeId, hostId) => places.get(placeKey(hostId, worktreeId)) ?? null,
    homeBot,
    sessionName: (entry: SessionBoardEntry, hostId) =>
      sessionNames.get(boardItemKey(hostId, entry.id)) ?? null,
    chatRoot: (sessionId) => board.chatRoots[sessionId] ?? sessionId,
    chat: (chatRoot) => board.chats[chatRoot] ?? null,
    startLabel: inboxStartLabel,
    noWorkspaceLabel: t('sessionQuestions.noWorkspace', 'No workspace')
  }
  const placed = ({ host, entry }: HostedBoardEntry): boolean =>
    ready ||
    !entry.worktreeId ||
    places.get(placeKey(host.hostId, entry.worktreeId)) != null ||
    homeBot(entry.worktreeId, host.hostId) !== null
  return {
    board,
    bots,
    level: filter.level,
    hidden: hiddenInboxSources(filter),
    items: buildAllFeedItems(
      buildBoardFeedItems(board.entries.filter(placed), lookup),
      bots.needsYou,
      lookup
    ),
    archive: buildBoardFeedItems(board.archive.filter(placed), lookup)
  }
}

/** The Inbox panel's feed and archive; `archiveLimit`: archived entries to read. */
export function useInboxFeed(archiveLimit: number): InboxFeed {
  const { board, bots, level, hidden, items, archive } = useInboxItems(archiveLimit, true)
  return {
    ...inboxFeedContent(items, archive, hidden, inboxStartLabel),
    loaded: board.loaded && (archiveLimit === 0 || board.archiveLoaded),
    level,
    archiveTruncated: board.archiveTruncated,
    bots: bots.all
  }
}

/** What the Inbox's tab counts as waiting: the items its feed shows, hidden sources left out. */
export function useInboxWaitingCount(): number {
  const { items, hidden } = useInboxItems(0, false)
  return shownInboxItems(items, hidden).length
}
