// Inbox sources at each level, and the merged, newest-first feed.
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import { chatPaneKeySessionId } from '../../../../shared/agent-session/view/chat-pane-address'
import type {
  SessionBoardChat,
  SessionBoardEntry
} from '../../../../shared/session-board/session-board-entry'
import type { InboxSourceLevel } from '../../../../shared/session-board/inbox-source-filter'
import type { BotOnHost } from '@/lib/bot-hosts'
import type { BotNeedsYouEntry } from './use-bot-needs-you-items'

/** What a bot source's avatar needs. */
export type InboxSourceBot = Pick<Bot, 'id' | 'name' | 'avatar' | 'avatarColor' | 'avatarOutfit'> &
  BotOnHost

/** One Inbox source: what its chip and checklist row are keyed and named by; a bot's carries the bot. */
export type FeedSource = { key: string; label: string; bot?: InboxSourceBot }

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
  homeBot: (worktreeId: string) => InboxSourceBot | null
  /** The open tab name of an entry's session, read at the Agent level only. */
  sessionName: (entry: SessionBoardEntry) => string | null
  /** A chat's first session for a session a /clear moved past it; bot items name chats by it. */
  chatRoot: (sessionId: string) => string
  /** A chat's name and start by its first session, or null when the host doesn't say. */
  chat: (chatRoot: string) => SessionBoardChat | null
  /** A chat's start, short, for telling unnamed chats apart. */
  startLabel: (at: number) => string
  noWorkspaceLabel: string
}

/** What naming a bot item's source needs. */
export type InboxBotSourceLookup = Pick<InboxSourceLookup, 'level' | 'chat' | 'startLabel'>

/** An unnamed chat: its agent's name and when it started, or the name alone when that is unknown. */
const unnamedChatLabel = (
  name: string,
  chat: SessionBoardChat | null,
  startLabel: (at: number) => string
): string => (chat ? `${name} · ${startLabel(chat.startedAt)}` : name)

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

const botSource = (bot: InboxSourceBot): FeedSource => ({
  key: `bot:${bot.id}`,
  label: bot.name,
  bot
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
    const chatRoot = sessionId ? lookup.chatRoot(sessionId) : null
    const chat = chatRoot ? lookup.chat(chatRoot) : null
    const source: FeedSource = chatRoot
      ? {
          key: sessionSourceKey(chatRoot),
          label:
            lookup.sessionName(entry) ??
            chat?.name ??
            unnamedChatLabel(home.label, chat, lookup.startLabel),
          ...(bot ? { bot } : {})
        }
      : home
    return { source, label: home.label }
  }
  return { source: place?.[lookup.level] ?? home, label: home.label }
}

/**
 * A bot item's source: its bot, or at the Agent level its chat, by its title. The Home Chat is one per bot,
 * so the bot's name; another chat without a title is the bot's name and the chat's start.
 */
export function botItemSource(
  bot: InboxSourceBot,
  item: Pick<BotItem, 'chat'>,
  lookup: InboxBotSourceLookup
): FeedSource {
  if (lookup.level !== 'agent') {
    return botSource(bot)
  }
  const chat = lookup.chat(item.chat.id)
  const label =
    item.chat.kind === 'home'
      ? bot.name
      : item.chat.title || chat?.name || unnamedChatLabel(bot.name, chat, lookup.startLabel)
  return { key: sessionSourceKey(item.chat.id), label, bot }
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
  lookup: InboxBotSourceLookup
): FeedItem[] {
  const items: FeedItem[] = [...boardItems]
  for (const { bot, items: botItems } of botEntries) {
    for (const item of botItems) {
      items.push({
        kind: 'bot',
        key: `bot:${bot.hostId}:${bot.id}:${item.uid}`,
        source: botItemSource(bot, item, lookup),
        label: bot.name,
        bot,
        item,
        sortAt: Math.max(item.lastActivityAt, item.snoozedUntil ?? 0)
      })
    }
  }
  return items.sort((a, b) => b.sortAt - a.sortAt)
}

export type InboxSourceCount = { source: FeedSource; count: number }

type CountedSource = InboxSourceCount & { place: string; firstAt: number }

// Only Agent-level sources are sessions; a bot avatar already tells a bot's from a workspace's.
const sameKindLabel = ({ key, label, bot }: FeedSource): string | null =>
  key.startsWith('session:') ? `${bot ? 'bot' : 'workspace'}\n${label}` : null

/** Sessions of one kind that share a label get `suffix` after it, where it adds something. */
function tellApart(
  all: readonly CountedSource[],
  suffix: (held: CountedSource) => string | null
): CountedSource[] {
  const seen = new Set<string>()
  const shared = new Set<string>()
  for (const { source } of all) {
    const label = sameKindLabel(source)
    if (label !== null) {
      ;(seen.has(label) ? shared : seen).add(label)
    }
  }
  return all.map((held) => {
    const label = sameKindLabel(held.source)
    const extra = label !== null && shared.has(label) ? suffix(held) : null
    return extra
      ? { ...held, source: { ...held.source, label: `${held.source.label} · ${extra}` } }
      : held
  })
}

/**
 * Each source in the order it first appears in `counted`, then those only in `listed` at 0. Agent sessions
 * of the same kind (a bot's, or a workspace's) that share a label get their workspace after it, and any
 * still alike when each first wrote, by `startLabel`.
 */
export function inboxSourceCounts(
  counted: readonly FeedItem[],
  listed: readonly FeedItem[] = [],
  startLabel?: (at: number) => string
): InboxSourceCount[] {
  const counts = new Map<string, CountedSource>()
  const add = (item: FeedItem, step: number): void => {
    const held = counts.get(item.source.key)
    if (held) {
      held.count += step
      held.firstAt = Math.min(held.firstAt, item.sortAt)
    } else {
      counts.set(item.source.key, {
        source: item.source,
        count: step,
        place: item.label,
        firstAt: item.sortAt
      })
    }
  }
  counted.forEach((item) => add(item, 1))
  listed.forEach((item) => add(item, 0))
  const placed = tellApart([...counts.values()], ({ source, place }) =>
    place !== source.label ? place : null
  )
  const apart = startLabel ? tellApart(placed, ({ firstAt }) => startLabel(firstAt)) : placed
  return apart.map(({ source, count }) => ({ source, count }))
}

/** What the Inbox shows of a feed and its archive while `hidden` source keys are left out. */
export type InboxFeedContent = {
  /** Every source in the feed or the archive, hidden or not, with what waits in it. */
  sources: readonly InboxSourceCount[]
  hidden: ReadonlySet<string>
  items: readonly FeedItem[]
  archive: readonly BoardFeedItem[]
  /** The archive with hidden sources too, so the filter can count and delete theirs. */
  archiveAll: readonly BoardFeedItem[]
}

export function inboxFeedContent(
  items: readonly FeedItem[],
  archive: readonly BoardFeedItem[],
  hidden: ReadonlySet<string>,
  startLabel?: (at: number) => string
): InboxFeedContent {
  const shown = (item: FeedItem): boolean => !hidden.has(item.source.key)
  return {
    sources: inboxSourceCounts(items, archive, startLabel),
    hidden,
    items: items.filter(shown),
    archive: archive.filter(shown),
    archiveAll: archive
  }
}
