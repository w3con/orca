// Inbox sources at each level, and the merged, newest-first feed.
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import { chatPaneKeySessionId } from '../../../../shared/agent-session/view/chat-pane-address'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { InboxSourceLevel } from '../../../../shared/session-board/inbox-source-filter'
import type { BotNeedsYouEntry } from './use-bot-needs-you-items'

/** One Inbox source: what its chip and checklist row are keyed and named by. */
export type FeedSource = { key: string; label: string }

/** A workspace as a source at the Group, Project and Workspace levels. */
export type InboxPlace = Record<'group' | 'project' | 'workspace', FeedSource>

type FeedItemBase = {
  key: string
  /** The source at the chosen level. */
  source: FeedSource
  /** The card's own source line: its workspace, or its bot. */
  label: string
  sortAt: number
}

export type BoardFeedItem = FeedItemBase & { kind: 'board'; entry: SessionBoardEntry }

export type BotFeedItem = FeedItemBase & {
  kind: 'bot'
  bot: Bot & { hostId: typeof LOCAL_EXECUTION_HOST_ID }
  item: BotItem
}

export type FeedItem = BoardFeedItem | BotFeedItem

/** What naming a source needs from outside the feed. */
export type InboxSourceLookup = {
  level: InboxSourceLevel
  /** The workspace at each level, or null when Orca doesn't know it. */
  place: (worktreeId: string) => InboxPlace | null
  /** The bot whose home folder workspace this is. */
  homeBot: (worktreeId: string) => Pick<Bot, 'id' | 'name'> | null
  /** The open tab name of an entry's session, read at the Agent level only. */
  sessionName: (entry: SessionBoardEntry) => string | null
  noWorkspaceLabel: string
}

export function workspaceSourceKey(worktreeId: string): string {
  return `workspace:${worktreeId}`
}

/** The agent session an entry came from: its chat's session id, else its pane. */
export function boardEntrySessionId(
  entry: Pick<SessionBoardEntry, 'paneKey' | 'orcaSessionId'>
): string | null {
  return (
    entry.orcaSessionId ??
    (entry.paneKey ? (chatPaneKeySessionId(entry.paneKey) ?? entry.paneKey) : null)
  )
}

// A bot's chats are sessions in its home, so a chat's items and its board entries share this key.
const sessionSourceKey = (sessionId: string): string => `session:${sessionId}`

const botSource = (bot: Pick<Bot, 'id' | 'name'>): FeedSource => ({
  key: `bot:${bot.id}`,
  label: bot.name
})

/** A board entry's source at the lookup's level, and its card's source line. */
export function boardEntrySource(
  entry: SessionBoardEntry,
  lookup: InboxSourceLookup
): { source: FeedSource; label: string } {
  const worktreeId = entry.worktreeId ?? ''
  const bot = worktreeId ? lookup.homeBot(worktreeId) : null
  const place = worktreeId && !bot ? lookup.place(worktreeId) : null
  // A bot is one source above the Agent level, whatever folder its home is.
  const home: FeedSource = bot
    ? botSource(bot)
    : (place?.workspace ??
      (worktreeId
        ? {
            key: workspaceSourceKey(worktreeId),
            label: getWorktreePathBasenameFromId(worktreeId) ?? lookup.noWorkspaceLabel
          }
        : { key: 'none', label: lookup.noWorkspaceLabel }))
  if (lookup.level === 'agent') {
    const sessionId = boardEntrySessionId(entry)
    const source = sessionId
      ? { key: sessionSourceKey(sessionId), label: lookup.sessionName(entry) ?? home.label }
      : home
    return { source, label: home.label }
  }
  return { source: place?.[lookup.level] ?? home, label: home.label }
}

/** A bot item's source: its bot, or at the Agent level its chat, named by the bot when the chat has no title. */
export function botItemSource(
  bot: Pick<Bot, 'id' | 'name'>,
  item: Pick<BotItem, 'chat'>,
  level: InboxSourceLevel
): FeedSource {
  return level === 'agent'
    ? {
        key: sessionSourceKey(item.chat.id),
        label: (item.chat.kind === 'home' ? null : item.chat.title) || bot.name
      }
    : botSource(bot)
}

/** Board entries as feed items, in the order given. */
export function buildBoardFeedItems(
  entries: readonly SessionBoardEntry[],
  lookup: InboxSourceLookup
): BoardFeedItem[] {
  return entries.map((entry) => ({
    kind: 'board',
    key: `board:${entry.id}`,
    ...boardEntrySource(entry, lookup),
    entry,
    sortAt: entry.createdAt
  }))
}

/** Merges board items and bot items into one feed, newest first. */
export function buildAllFeedItems(
  boardItems: readonly BoardFeedItem[],
  botEntries: readonly BotNeedsYouEntry[],
  level: InboxSourceLevel
): FeedItem[] {
  const items: FeedItem[] = [...boardItems]
  for (const { bot, items: botItems } of botEntries) {
    for (const item of botItems) {
      items.push({
        kind: 'bot',
        key: `bot:${bot.hostId}:${bot.id}:${item.uid}`,
        source: botItemSource(bot, item, level),
        label: bot.name,
        bot,
        item,
        sortAt: Math.max(item.lastActivityAt, item.snoozedUntil ?? 0)
      })
    }
  }
  return items.sort((a, b) => b.sortAt - a.sortAt)
}

export type InboxSourceCount = { source: FeedSource; waiting: number }

/** Every source in the feed then the archive, in the order each first appears, with how much of it waits. */
function inboxSourceCounts(
  items: readonly FeedItem[],
  archive: readonly FeedItem[]
): InboxSourceCount[] {
  const counts = new Map<string, InboxSourceCount>()
  for (const item of items) {
    const held = counts.get(item.source.key)
    if (held) {
      held.waiting += 1
    } else {
      counts.set(item.source.key, { source: item.source, waiting: 1 })
    }
  }
  for (const item of archive) {
    if (!counts.has(item.source.key)) {
      counts.set(item.source.key, { source: item.source, waiting: 0 })
    }
  }
  return [...counts.values()]
}

/** What the Inbox shows of a feed and its archive while `hidden` source keys are left out. */
export type InboxFeedContent = {
  /** Every source, hidden or not, with what waits in it. */
  sources: readonly InboxSourceCount[]
  hidden: ReadonlySet<string>
  items: readonly FeedItem[]
  archive: readonly BoardFeedItem[]
}

export function inboxFeedContent(
  items: readonly FeedItem[],
  archive: readonly BoardFeedItem[],
  hidden: ReadonlySet<string>
): InboxFeedContent {
  const shown = (item: FeedItem): boolean => !hidden.has(item.source.key)
  return {
    sources: inboxSourceCounts(items, archive),
    hidden,
    items: items.filter(shown),
    archive: archive.filter(shown)
  }
}
