// Inbox sources at each level, and the merged, newest-first feed.
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import { chatPaneKeySessionId } from '../../../../shared/agent-session/view/chat-pane-address'
import type {
  OwnerInboxChat,
  OwnerInboxEntry
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import type { OwnerInboxSourceFields } from '../../../../shared/owner-inbox/owner-inbox-open-counts'
import type { InboxSourceLevel } from '../../../../shared/owner-inbox/inbox-source-filter'
import {
  inboxSourceKey,
  inboxSourceKeyOnHost
} from '../../../../shared/owner-inbox/inbox-source-key'
import type { BotOnHost } from '@/lib/bot-hosts'
import type { BotNeedsYouEntry } from './inbox-bot-needs-you'
import type { InboxHost } from './inbox-hosts'
import type { HostedInboxEntry } from './inbox-entry-store'
import { tellItemHostsApart } from './inbox-host-labels'
import { inboxSourceCounts, type InboxSourceCount } from './inbox-source-counts'

/** What a bot source's avatar needs. */
export type InboxSourceBot = Pick<Bot, 'id' | 'name' | 'avatar' | 'avatarColor' | 'avatarOutfit'> &
  BotOnHost

/** One Inbox source: what its chip and checklist row are keyed and named by; a bot's carries the bot, and a
 *  paired server's place its server's name, to tell it from a place of the same name elsewhere. */
export type FeedSource = { key: string; label: string; bot?: InboxSourceBot; host?: string }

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

export type InboxEntryFeedItem = FeedItemBase & {
  kind: 'entry'
  entry: OwnerInboxEntry
  /** The computer whose inbox holds the entry: every owner action goes there. */
  host: InboxHost
}

// A listed bot carries the host that listed it, whatever its stored type says.
export type BotFeedItem = FeedItemBase & {
  kind: 'bot'
  bot: Bot
  item: BotItem
  /** The chat that raised the item, as its host names it. */
  chat: OwnerInboxChat | null
}

export type FeedItem = InboxEntryFeedItem | BotFeedItem

/** What naming a source needs from outside the feed. */
export type InboxSourceLookup = {
  level: InboxSourceLevel
  /** The workspace on its host at each level, or null when Orca doesn't know it. */
  place: (worktreeId: string, hostId: ExecutionHostId) => InboxPlace | null
  /** The bot on the host whose home folder workspace this is. */
  homeBot: (worktreeId: string, hostId: ExecutionHostId) => InboxSourceBot | null
  /** The open tab name of an entry's session, read at the Agent level only. */
  sessionName: (entry: OwnerInboxSourceFields, hostId: ExecutionHostId) => string | null
  /** A chat's first session for a session a /clear moved past it; bot items name chats by it. */
  chatRoot: (sessionId: string) => string
  /** A chat's name and start by its first session, or null when the host doesn't say. */
  chat: (chatRoot: string) => OwnerInboxChat | null
  /** A chat's start, short, for telling unnamed chats apart. */
  startLabel: (at: number) => string
  noWorkspaceLabel: string
}

/** What naming a bot item's source needs. */
export type InboxBotSourceLookup = Pick<InboxSourceLookup, 'level' | 'chat' | 'startLabel'>

/** An unnamed chat: its agent's name and when it started, or the name alone when that is unknown. */
const unnamedChatLabel = (
  name: string,
  chat: OwnerInboxChat | null,
  startLabel: (at: number) => string
): string => (chat ? `${name} · ${startLabel(chat.startedAt)}` : name)

/** A paired server's place is its own source: the same workspace id there is another workspace. */
function onInboxHost(source: FeedSource, host: Pick<InboxHost, 'hostId' | 'name'>): FeedSource {
  if (host.hostId === LOCAL_EXECUTION_HOST_ID) {
    return source
  }
  const key = inboxSourceKeyOnHost(source.key, host.hostId)
  // A group is the owner's own, whichever computer its projects are on.
  return key === source.key ? source : { ...source, key, host: host.name ?? host.hostId }
}

/** The agent session an entry came from: its chat's session id, else its pane. */
export function inboxEntrySessionId(
  entry: Pick<OwnerInboxEntry, 'paneKey' | 'orcaSessionId'>
): string | null {
  return (
    entry.orcaSessionId ??
    (entry.paneKey ? (chatPaneKeySessionId(entry.paneKey) ?? entry.paneKey) : null)
  )
}

// A bot's chats are sessions in its home, so a chat's items and its inbox entries share this key.
const sessionSourceKey = (id: string): string => inboxSourceKey({ kind: 'session', id })

// A local bot keeps its plain key, so hidden filters saved before servers joined still match.
const botSource = (bot: InboxSourceBot): FeedSource => ({
  key: inboxSourceKey({ kind: 'bot', id: bot.id, hostId: bot.hostId }),
  label: bot.name,
  bot
})

/** A bot's own source key, as its items carry above the Agent level. */
export const botSourceKey = (bot: InboxSourceBot): string => botSource(bot).key

/** A inbox entry's source at the lookup's level, and its card's source line. It reads only the fields a
 *  source is named by, so a host's counts of open entries name theirs as its entries do. */
export function inboxEntrySource(
  { entry, host }: { entry: OwnerInboxSourceFields; host: InboxHost },
  lookup: InboxSourceLookup
): { source: FeedSource; label: string } {
  const worktreeId = entry.worktreeId ?? ''
  const bot = worktreeId ? lookup.homeBot(worktreeId, host.hostId) : null
  const place = worktreeId && !bot ? lookup.place(worktreeId, host.hostId) : null
  // A bot is one source above the Agent level, whatever folder its home is.
  const home: FeedSource = bot
    ? botSource(bot)
    : onInboxHost(
        place?.workspace ??
          (worktreeId
            ? {
                key: inboxSourceKey({
                  kind: 'workspace',
                  id: worktreeId,
                  hostId: LOCAL_EXECUTION_HOST_ID
                }),
                label: getWorktreePathBasenameFromId(worktreeId) ?? lookup.noWorkspaceLabel
              }
            : {
                key: inboxSourceKey({ kind: 'none', hostId: LOCAL_EXECUTION_HOST_ID }),
                label: lookup.noWorkspaceLabel
              }),
        host
      )
  if (lookup.level === 'agent') {
    const sessionId = inboxEntrySessionId(entry)
    const chatRoot = sessionId ? lookup.chatRoot(sessionId) : null
    const chat = chatRoot ? lookup.chat(chatRoot) : null
    const source: FeedSource = chatRoot
      ? {
          key: sessionSourceKey(chatRoot),
          label:
            lookup.sessionName(entry, host.hostId) ??
            chat?.name ??
            unnamedChatLabel(home.label, chat, lookup.startLabel),
          ...(bot ? { bot } : {})
        }
      : home
    return { source, label: home.label }
  }
  const level = place?.[lookup.level]
  return { source: (level && onInboxHost(level, host)) ?? home, label: home.label }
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

/** Inbox entries as feed items, in the order given. */
export function buildInboxEntryFeedItems(
  entries: readonly HostedInboxEntry[],
  lookup: InboxSourceLookup
): InboxEntryFeedItem[] {
  return entries.map((hosted) => ({
    kind: 'entry',
    key: inboxEntryItemKey(hosted.host.hostId, hosted.entry.id),
    ...inboxEntrySource(hosted, lookup),
    entry: hosted.entry,
    host: hosted.host,
    sortAt: hosted.entry.createdAt
  }))
}

/** An entry item's key: an entry id names it only on its own host. */
export function inboxEntryItemKey(hostId: ExecutionHostId, id: string): string {
  return `entry:${hostId}\0${id}`
}

/** Merges entry items and bot items into one feed, newest first. */
export function buildAllFeedItems(
  entryItems: readonly InboxEntryFeedItem[],
  botEntries: readonly Pick<BotNeedsYouEntry, 'bot' | 'items'>[],
  lookup: InboxBotSourceLookup
): FeedItem[] {
  const items: FeedItem[] = [...entryItems]
  for (const { bot, items: botItems } of botEntries) {
    for (const item of botItems) {
      items.push({
        kind: 'bot',
        key: `bot:${bot.hostId}:${bot.id}:${item.uid}`,
        source: botItemSource(bot, item, lookup),
        label: bot.name,
        bot,
        item,
        chat: lookup.chat(item.chat.id),
        sortAt: Math.max(item.lastActivityAt, item.snoozedUntil ?? 0)
      })
    }
  }
  return items.sort((a, b) => b.sortAt - a.sortAt)
}

/** What the Inbox shows of a feed and its archive while `hidden` source keys are left out. */
export type InboxFeedContent = {
  /** Every source in the feed or the archive, hidden or not, with what waits in it. */
  sources: readonly InboxSourceCount[]
  hidden: ReadonlySet<string>
  items: readonly FeedItem[]
  archive: readonly InboxEntryFeedItem[]
  /** The archive with hidden sources too, so the filter can count and delete theirs. */
  archiveAll: readonly InboxEntryFeedItem[]
}

/** The items a filter shows: none of a hidden source. */
export function shownInboxItems<T extends FeedItem>(
  items: readonly T[],
  hidden: ReadonlySet<string>
): T[] {
  return items.filter((item) => !hidden.has(item.source.key))
}

export function inboxFeedContent(
  items: readonly FeedItem[],
  archive: readonly InboxEntryFeedItem[],
  hidden: ReadonlySet<string>,
  startLabel?: (at: number) => string
): InboxFeedContent {
  const named = tellItemHostsApart([...items, ...archive])
  const namedArchive = archive.map(named)
  return {
    sources: inboxSourceCounts(items, archive, startLabel),
    hidden,
    items: shownInboxItems(items.map(named), hidden),
    archive: shownInboxItems(namedArchive, hidden),
    archiveAll: namedArchive
  }
}
