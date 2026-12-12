// Source keys/labels and merged sort for the Inbox feed.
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
 * Board entries as feed items, in the order given, each labelled by its workspace.
 * `workspaceLabel`: the sidebar name for a worktreeId, or null if unknown.
 * `noWorkspaceLabel`: the label of an entry whose workspace has no name.
 */
export function buildBoardFeedItems(
  entries: readonly SessionBoardEntry[],
  workspaceLabel: (worktreeId: string) => string | null,
  noWorkspaceLabel: string
): BoardFeedItem[] {
  return entries.map((entry) => {
    const worktreeId = entry.worktreeId ?? ''
    const label =
      (worktreeId
        ? (workspaceLabel(worktreeId) ?? getWorktreePathBasenameFromId(worktreeId))
        : null) ?? noWorkspaceLabel
    return {
      kind: 'board',
      key: `board:${entry.id}`,
      source: { kind: 'board', worktreeId, label },
      entry,
      sortAt: entry.createdAt
    }
  })
}

/** Merges board items and bot items into one feed, newest first. */
export function buildAllFeedItems(
  boardItems: readonly BoardFeedItem[],
  botEntries: readonly BotNeedsYouEntry[]
): FeedItem[] {
  const items: FeedItem[] = [...boardItems]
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
