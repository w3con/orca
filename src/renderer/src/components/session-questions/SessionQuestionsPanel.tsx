import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Badge } from '@/components/ui/badge'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  withInboxSourceShown,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import { SessionBoardArchive } from './SessionBoardArchive'
import { SessionBoardList } from './SessionBoardList'
import { SessionNoteCard } from './SessionNoteCard'
import { SessionQuestionCard } from './SessionQuestionCard'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { InboxSourceFilterMenu } from './InboxSourceFilterMenu'
import { useInboxFeed } from './use-inbox-feed'
import type { FeedItem, InboxFeedContent } from './all-owner-feed-items'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }
// Source keys carry a prefix, so this never names a source.
const ALL = 'all'

/** Pure Inbox layout: the filter, source chips, the merged list and its archive. For fixtures, pass synthetic content. */
export function InboxFeedView({
  content,
  level,
  archiveTruncated,
  onSettleBoard,
  onLevelChange,
  onSourceShownChange
}: {
  content: InboxFeedContent
  level: InboxSourceLevel
  archiveTruncated: boolean
  onSettleBoard: (entry: SessionBoardEntry) => void
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { items, archive, sources, hidden } = content
  const chips = sources.filter(({ source, waiting }) => waiting > 0 && !hidden.has(source.key))
  const showChips = chips.length > 1
  const hidesWaiting = sources.some(({ source, waiting }) => waiting > 0 && hidden.has(source.key))
  const [filterKey, setFilterKey] = useState<string | null>(null)
  const effectiveKey =
    showChips && chips.some(({ source }) => source.key === filterKey) ? filterKey : null

  const filtered = effectiveKey ? items.filter((item) => item.source.key === effectiveKey) : items
  const filteredArchive = effectiveKey
    ? archive.filter((item) => item.source.key === effectiveKey)
    : archive

  const renderItem = (item: FeedItem): React.JSX.Element => {
    if (item.kind === 'bot') {
      return <BotNeedsYouItemCard key={item.key} bot={item.bot} item={item.item} />
    }
    return item.entry.kind === 'question' ? (
      <SessionQuestionCard
        key={item.key}
        entry={item.entry}
        target={LOCAL_TARGET}
        session={item.label}
        onSettled={onSettleBoard}
      />
    ) : (
      <SessionNoteCard
        key={item.key}
        entry={item.entry}
        target={LOCAL_TARGET}
        session={item.label}
        onSettled={onSettleBoard}
      />
    )
  }

  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {showChips ? (
            <ToggleGroup
              type="single"
              value={effectiveKey ?? ALL}
              // Clicking the selected chip again keeps it selected.
              onValueChange={(value) => value && setFilterKey(value === ALL ? null : value)}
              variant="filter-pill"
            >
              <ToggleGroupItem value={ALL}>
                {t('sessionQuestions.allSources', 'All')}
                <Badge variant="compactMuted" className="ml-1">
                  {items.length}
                </Badge>
              </ToggleGroupItem>
              {chips.map(({ source, waiting }) => (
                <ToggleGroupItem key={source.key} value={source.key} className="max-w-full">
                  <span className="min-w-0 truncate">{source.label}</span>
                  <Badge variant="compactMuted" className="ml-1">
                    {waiting}
                  </Badge>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : null}
        </div>
        <InboxSourceFilterMenu
          level={level}
          sources={sources}
          hidden={hidden}
          onLevelChange={onLevelChange}
          onSourceShownChange={onSourceShownChange}
        />
      </div>
      {filtered.length > 0 ? (
        <SessionBoardList>{filtered.map(renderItem)}</SessionBoardList>
      ) : (
        <p className="px-2 py-3 text-center text-xs text-muted-foreground">
          {hidesWaiting
            ? t('sessionQuestions.shownEmpty', 'Nothing is waiting in the sources shown.')
            : t('sessionQuestions.allEmpty', 'Nothing is waiting for you across your workspaces.')}
        </p>
      )}
      <SessionBoardArchive items={filteredArchive} truncated={archiveTruncated} />
    </div>
  )
}

/** The right sidebar's Inbox panel: what agent sessions in every local workspace and local bots need from their owner. */
export default function SessionQuestionsPanel(): React.JSX.Element | null {
  const feed = useInboxFeed()
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const setFilter = useAppStore((state) => state.setInboxSourceFilter)
  if (!feed.loaded) {
    return null
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxFeedView
        content={feed}
        level={feed.level}
        archiveTruncated={feed.archiveTruncated}
        onSettleBoard={feed.settle}
        onLevelChange={(level) => setFilter({ ...filter, level })}
        onSourceShownChange={(key, shown) => setFilter(withInboxSourceShown(filter, key, shown))}
      />
    </div>
  )
}
