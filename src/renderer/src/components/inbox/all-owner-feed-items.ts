// The merged, newest-first feed of inbox entries and bots' Needs you items.
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type {
  OwnerInboxChat,
  OwnerInboxEntry
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import type { BotNeedsYouEntry } from './inbox-bot-needs-you'

type FeedItemBase = {
  key: string
  /** The card's own source line: its workspace, or its bot. */
  label: string
  sortAt: number
}

export type InboxEntryFeedItem = FeedItemBase & {
  kind: 'entry'
  entry: OwnerInboxEntry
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

/** Inbox entries as feed items, in the order given; `labelOf` names the source line of each. */
export function buildInboxEntryFeedItems(
  entries: readonly OwnerInboxEntry[],
  labelOf: (entry: OwnerInboxEntry) => string
): InboxEntryFeedItem[] {
  return entries.map((entry) => ({
    kind: 'entry',
    key: `entry:${entry.id}`,
    label: labelOf(entry),
    entry,
    sortAt: entry.createdAt
  }))
}

/** Merges entry items and bot items into one feed, newest first. `chatOf`: a chat by its first session. */
export function buildAllFeedItems(
  entryItems: readonly InboxEntryFeedItem[],
  botEntries: readonly Pick<BotNeedsYouEntry, 'bot' | 'items'>[],
  chatOf: (chatId: string) => OwnerInboxChat | null
): FeedItem[] {
  const items: FeedItem[] = [...entryItems]
  for (const { bot, items: botItems } of botEntries) {
    for (const item of botItems) {
      items.push({
        kind: 'bot',
        key: `bot:${bot.hostId}:${bot.id}:${item.uid}`,
        label: bot.name,
        bot,
        item,
        chat: chatOf(item.chat.id),
        sortAt: Math.max(item.lastActivityAt, item.snoozedUntil ?? 0)
      })
    }
  }
  return items.sort((a, b) => b.sortAt - a.sortAt)
}
