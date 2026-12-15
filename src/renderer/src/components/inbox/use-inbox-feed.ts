// What the Inbox shows, and its tab's count of what waits, named at the chosen level. The panel reads every
// entry and bot item; the tab only the counts each host publishes, so a closed Inbox loads no list.
import { useShallow } from '@/store/shallow'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import type { OwnerInboxSourceFields } from '../../../../shared/owner-inbox/owner-inbox-open-counts'
import {
  hiddenInboxSources,
  type InboxSourceFilter,
  type InboxSourceLevel
} from '../../../../shared/owner-inbox/inbox-source-filter'
import {
  inboxSessionName,
  inboxStartLabel,
  INBOX_PLACE_KEYS,
  selectInboxPlace,
  selectInboxPlaceState,
  type InboxPlaceState
} from './inbox-source-label'
import { useInboxEntries, type InboxEntries } from './inbox-entry-store'
import { useInboxOpenCounts } from './inbox-open-counts-store'
import { useInboxBots, type InboxBots } from './inbox-bot-needs-you'
import type { InboxHost } from './inbox-hosts'
import {
  botSourceKey,
  inboxEntrySource,
  inboxEntrySessionId,
  buildAllFeedItems,
  buildInboxEntryFeedItems,
  inboxFeedContent,
  shownInboxItems,
  type InboxEntryFeedItem,
  type FeedItem,
  type InboxFeedContent,
  type InboxPlace,
  type InboxSourceLookup
} from './all-owner-feed-items'

/** What the Inbox shows at the chosen level, with the inbox's own state. */
export type InboxFeed = InboxFeedContent & {
  loaded: boolean
  /** The latest read failed; until something loads, what waits is unknown. */
  failed: boolean
  level: InboxSourceLevel
  archiveTruncated: boolean
  /** Every bot the inbox hosts list. */
  bots: InboxBots['all']
}

/** An entry, or a host's count of them, with the computer whose inbox holds it. */
type SourceRef = { host: InboxHost; entry: OwnerInboxSourceFields }

// This app's own entries name places as before; a server's pick its own among same-id workspaces.
const placeKey = (hostId: string, worktreeId: string): string => `${hostId}\0${worktreeId}`
const sessionNameKey = (hostId: string, entry: OwnerInboxSourceFields): string =>
  `${hostId}\0${entry.worktreeId ?? ''}\0${inboxEntrySessionId(entry) ?? ''}`

/** The tab names of the entries' sessions, by session; read at the Agent level only. Only the tabs of
 *  the entries' workspaces are selected, so another workspace's tabs never re-render the Inbox. */
function useSessionNames(
  refs: readonly SourceRef[],
  wanted: boolean,
  placeState: InboxPlaceState
): ReadonlyMap<string, string | null> {
  const worktreeIds = wanted
    ? [...new Set(refs.flatMap(({ entry }) => (entry.worktreeId ? [entry.worktreeId] : [])))]
    : []
  const tabs = useAppStoreKey(
    'unifiedTabsByWorktree',
    useShallow((byWorktree) => worktreeIds.map((id) => byWorktree[id]))
  )
  const tabsOf = new Map(worktreeIds.map((id, index) => [id, tabs[index]]))
  return new Map(
    (wanted ? refs : []).map(({ host, entry }) => [
      sessionNameKey(host.hostId, entry),
      inboxSessionName(
        placeState,
        entry.worktreeId ? tabsOf.get(entry.worktreeId) : undefined,
        entry,
        host.hostId
      )
    ])
  )
}

type InboxSourceNaming = {
  lookup: InboxSourceLookup
  /** Whether the entry's workspace is known, or the store loaded: entries of one it hasn't wait, so a hidden
   *  project never flashes in. */
  placed: (ref: SourceRef) => boolean
}

/** Names the sources of `refs` at the filter's level. `names`: name Agent-level sources by their tabs (only
 *  labels, never keys, depend on them). */
function useInboxSourceNaming(
  filter: InboxSourceFilter,
  refs: readonly SourceRef[],
  names: boolean,
  chatsOf: Pick<InboxEntries, 'chatRoots' | 'chats'>,
  bots: InboxBots
): InboxSourceNaming {
  const t = useTranslate()
  const ready = useAppStoreKey('workspaceSessionReady')
  const placeState = useAppStoreFields(INBOX_PLACE_KEYS, selectInboxPlaceState)
  const sessionNames = useSessionNames(refs, names && filter.level === 'agent', placeState)
  const places = new Map<string, InboxPlace | null>()
  for (const { host, entry } of refs) {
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
    sessionName: (entry, hostId) => sessionNames.get(sessionNameKey(hostId, entry)) ?? null,
    chatRoot: (sessionId) => chatsOf.chatRoots[sessionId] ?? sessionId,
    chat: (chatRoot) => chatsOf.chats[chatRoot] ?? null,
    startLabel: inboxStartLabel,
    noWorkspaceLabel: t('inbox.noWorkspace', 'No workspace')
  }
  const placed = ({ host, entry }: SourceRef): boolean =>
    ready ||
    !entry.worktreeId ||
    places.get(placeKey(host.hostId, entry.worktreeId)) != null ||
    homeBot(entry.worktreeId, host.hostId) !== null
  return { lookup, placed }
}

type InboxItems = {
  inbox: InboxEntries
  bots: InboxBots
  level: InboxSourceLevel
  hidden: ReadonlySet<string>
  items: FeedItem[]
  archive: InboxEntryFeedItem[]
}

/** The feed and archive as items at the chosen level. `names`: see `useInboxSourceNaming`. */
function useInboxItems(archiveLimit: number, names: boolean): InboxItems {
  const inbox = useInboxEntries(archiveLimit)
  const bots = useInboxBots(true)
  const filter = useAppStoreKey('inboxSourceFilter')
  const refs = [...inbox.entries, ...inbox.archive]
  const { lookup, placed } = useInboxSourceNaming(filter, refs, names, inbox, bots)
  return {
    inbox,
    bots,
    level: filter.level,
    hidden: hiddenInboxSources(filter),
    items: buildAllFeedItems(
      buildInboxEntryFeedItems(inbox.entries.filter(placed), lookup),
      bots.needsYou,
      lookup
    ),
    archive: buildInboxEntryFeedItems(inbox.archive.filter(placed), lookup)
  }
}

/** The Inbox panel's feed and archive; `archiveLimit`: archived entries to read. */
export function useInboxFeed(archiveLimit: number): InboxFeed {
  const { inbox, bots, level, hidden, items, archive } = useInboxItems(archiveLimit, true)
  return {
    ...inboxFeedContent(items, archive, hidden, inboxStartLabel),
    loaded: inbox.loaded && (archiveLimit === 0 || inbox.archiveLoaded),
    failed: inbox.failed,
    level,
    archiveTruncated: inbox.archiveTruncated,
    bots: bots.all
  }
}

/**
 * What the Inbox's tab counts as waiting, hidden sources left out: each host's published count of open entries
 * by source, and each bot's published Needs you count. A bot's items are read only when the Agent level hides a
 * chat, which a bot's count cannot say apart.
 */
export function useInboxWaitingCount(): number {
  const counts = useInboxOpenCounts()
  const filter = useAppStoreKey('inboxSourceFilter')
  const hidden = hiddenInboxSources(filter)
  const readBotItems = filter.level === 'agent' && hidden.size > 0
  const bots = useInboxBots(readBotItems)
  const { lookup, placed } = useInboxSourceNaming(
    filter,
    counts.groups,
    false,
    { chatRoots: counts.chatRoots, chats: {} },
    bots
  )
  const entries = counts.groups.reduce(
    (sum, group) =>
      placed(group) && !hidden.has(inboxEntrySource(group, lookup).source.key)
        ? sum + group.count
        : sum,
    0
  )
  const shownBots = bots.needsYou.filter(({ bot }) => !hidden.has(botSourceKey(bot)))
  if (!readBotItems) {
    return entries + shownBots.reduce((sum, { count }) => sum + count, 0)
  }
  // A bot whose list is not read yet still counts what its host reports, unless the bot is hidden.
  const unread = shownBots.reduce((sum, bot) => sum + bot.unread, 0)
  return (
    entries + shownInboxItems(buildAllFeedItems([], bots.needsYou, lookup), hidden).length + unread
  )
}
