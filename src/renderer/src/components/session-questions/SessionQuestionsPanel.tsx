import { useCallback, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { selectInboxSourceLabel } from './inbox-source-label'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Badge } from '@/components/ui/badge'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { SessionBoardArchive } from './SessionBoardArchive'
import { SessionBoardList } from './SessionBoardList'
import { SessionNoteCard } from './SessionNoteCard'
import { SessionQuestionCard } from './SessionQuestionCard'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { useAllWorkspacesBoard } from './use-all-workspaces-board'
import { useBotNeedsYouItems } from './use-bot-needs-you-items'
import {
  buildAllFeedItems,
  buildBoardFeedItems,
  feedSources,
  sourceKey,
  type BoardFeedItem,
  type FeedItem,
  type FeedSource
} from './all-owner-feed-items'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

/** Pure Inbox layout: source filter chips, the merged list and its archive. For fixtures, pass synthetic items. */
export function InboxFeedView({
  items,
  archive,
  archiveTruncated,
  onSettleBoard
}: {
  items: readonly FeedItem[]
  /** What was dealt with or taken back, newest first. */
  archive: readonly BoardFeedItem[]
  archiveTruncated: boolean
  onSettleBoard: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  // An archive-only source keeps a chip, so its filter holds while it has anything to show.
  const sources = feedSources([...items, ...archive])
  const showChips = sources.length > 1
  const [filterKey, setFilterKey] = useState<string | null>(null)
  const effectiveKey =
    showChips && filterKey && sources.some((s) => sourceKey(s) === filterKey) ? filterKey : null

  const filtered = effectiveKey
    ? items.filter((item) => sourceKey(item.source) === effectiveKey)
    : items
  const filteredArchive = effectiveKey
    ? archive.filter((item) => sourceKey(item.source) === effectiveKey)
    : archive

  const countOf = (src: FeedSource): number =>
    items.filter((item) => sourceKey(item.source) === sourceKey(src)).length

  const renderItem = (item: FeedItem): React.JSX.Element => {
    if (item.kind === 'bot') {
      return <BotNeedsYouItemCard key={item.key} bot={item.bot} item={item.item} />
    }
    return item.entry.kind === 'question' ? (
      <SessionQuestionCard
        key={item.key}
        entry={item.entry}
        target={LOCAL_TARGET}
        session={item.source.label}
        onSettled={onSettleBoard}
      />
    ) : (
      <SessionNoteCard
        key={item.key}
        entry={item.entry}
        target={LOCAL_TARGET}
        session={item.source.label}
        onSettled={onSettleBoard}
      />
    )
  }

  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      {showChips ? (
        <ToggleGroup
          type="single"
          value={effectiveKey ?? ''}
          onValueChange={(v) => setFilterKey(v || null)}
          variant="filter-pill"
        >
          <ToggleGroupItem value="">
            {t('sessionQuestions.allSources', 'All')}
            <Badge variant="compactMuted" className="ml-1">
              {items.length}
            </Badge>
          </ToggleGroupItem>
          {sources.map((src) => (
            <ToggleGroupItem key={sourceKey(src)} value={sourceKey(src)}>
              {src.label}
              <Badge variant="compactMuted" className="ml-1">
                {countOf(src)}
              </Badge>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      {filtered.length > 0 ? (
        <SessionBoardList>{filtered.map(renderItem)}</SessionBoardList>
      ) : (
        <p className="px-2 py-3 text-center text-xs text-muted-foreground">
          {t('sessionQuestions.allEmpty', 'Nothing is waiting for you across your workspaces.')}
        </p>
      )}
      <SessionBoardArchive items={filteredArchive} truncated={archiveTruncated} />
    </div>
  )
}

/** The right sidebar's Inbox panel: what agent sessions in every local workspace and local bots need from their owner. */
export default function SessionQuestionsPanel(): React.JSX.Element | null {
  const t = useTranslate()
  const board = useAllWorkspacesBoard()
  const botEntries = useBotNeedsYouItems()
  const worktreeIds = [
    ...new Set(
      [...board.entries, ...board.archive].flatMap((entry) =>
        entry.worktreeId ? [entry.worktreeId] : []
      )
    )
  ]
  const idsKey = worktreeIds.join('\n')
  // A string selector: a fresh function or object would re-render forever.
  const labelsKey = useAppStore(
    useCallback(
      (state) =>
        idsKey
          .split('\n')
          .map((id) => (id ? (selectInboxSourceLabel(state, id) ?? '') : ''))
          .join('\n'),
      [idsKey]
    )
  )
  if (!board.loaded) {
    return null
  }
  const labels = labelsKey.split('\n')
  const workspaceLabel = (worktreeId: string): string | null =>
    labels[worktreeIds.indexOf(worktreeId)] || null
  const noWorkspaceLabel = t('sessionQuestions.noWorkspace', 'No workspace')
  const items = buildAllFeedItems(
    buildBoardFeedItems(board.entries, workspaceLabel, noWorkspaceLabel),
    botEntries
  )
  const archive = buildBoardFeedItems(board.archive, workspaceLabel, noWorkspaceLabel)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxFeedView
        items={items}
        archive={archive}
        archiveTruncated={board.archiveTruncated}
        onSettleBoard={board.settle}
      />
    </div>
  )
}
