// Source keys/labels and merged sort for the "All" feed.
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { BotNeedsYouEntry } from './use-bot-needs-you-items'

export type BoardFeedSource = { kind: 'board'; worktreeId: string; label: string }
export type BotFeedSource = { kind: 'bot'; botId: string; label: string }
export type FeedSource = BoardFeedSource | BotFeedSource

export type BoardFeedItem = {
  kind: 'board'
  key: string
  source: FeedSource
  entry: SessionBoardEntry
  sortAt: number
}

export type BotFeedItem = {
  kind: 'bot'
  key: string
  source: FeedSource
  bot: Bot & { hostId: typeof LOCAL_EXECUTION_HOST_ID }
  item: BotItem
  sortAt: number
}

export type FeedItem = BoardFeedItem | BotFeedItem

/** All unique sources in the feed, in the order they first appear. */
export function feedSources(items: readonly FeedItem[]): FeedSource[] {
  const seen = new Set<string>()
  const sources: FeedSource[] = []
  for (const item of items) {
    const key =
      item.source.kind === 'board' ? `board:${item.source.worktreeId}` : `bot:${item.source.botId}`
    if (!seen.has(key)) {
      seen.add(key)
      sources.push(item.source)
    }
  }
  return sources
}

export function sourceKey(source: FeedSource): string {
  return source.kind === 'board' ? `board:${source.worktreeId}` : `bot:${source.botId}`
}

/**
 * Builds the merged feed from board entries and bot items, newest first.
 * `workspaceLabel`: the sidebar name for a worktreeId, or null if unknown.
 * `sessionName`: the tab title for a board entry's session, or null if no open tab.
 * `sessionNotOpenLabel`: fallback when neither workspace nor session name is found.
 */
export function buildAllFeedItems(
  boardEntries: readonly SessionBoardEntry[],
  botEntries: readonly BotNeedsYouEntry[],
  workspaceLabel: (worktreeId: string) => string | null,
  sessionName: (entry: SessionBoardEntry) => string | null,
  sessionNotOpenLabel: string
): FeedItem[] {
  const items: FeedItem[] = []

  for (const entry of boardEntries) {
    const worktreeId = entry.worktreeId ?? ''
    const label =
      (entry.worktreeId ? workspaceLabel(entry.worktreeId) : null) ??
      (entry.worktreeId ? getWorktreePathBasenameFromId(entry.worktreeId) : null) ??
      sessionName(entry) ??
      sessionNotOpenLabel
    const source: FeedSource = { kind: 'board', worktreeId, label }
    items.push({ kind: 'board', key: `board:${entry.id}`, source, entry, sortAt: entry.createdAt })
  }

  for (const { bot, items: botItems } of botEntries) {
    const source: FeedSource = { kind: 'bot', botId: bot.id, label: bot.name }
    for (const item of botItems) {
      const sortAt = Math.max(item.lastActivityAt, item.snoozedUntil ?? 0)
      items.push({
        kind: 'bot',
        key: `bot:${bot.hostId}:${bot.id}:${item.uid}`,
        source,
        bot,
        item,
        sortAt
      })
    }
  }

  return items.sort((a, b) => b.sortAt - a.sortAt)
}
