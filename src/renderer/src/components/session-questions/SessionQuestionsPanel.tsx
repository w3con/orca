import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { ChevronRight } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { Bot } from '../../../../shared/bot-types'
import { Button } from '@/components/ui/button'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  SESSION_BOARD_ARCHIVE_LIMIT_MAX,
  type SessionBoardEntry
} from '../../../../shared/session-board/session-board-entry'
import {
  withInboxSourceShown,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import { InboxArchiveView } from './SessionBoardArchive'
import { SessionBoardList } from './SessionBoardList'
import { SessionNoteCard } from './SessionNoteCard'
import { SessionQuestionCard } from './SessionQuestionCard'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { InboxSourceChips, useSelectedSource } from './InboxSourceChips'
import { InboxSourceFilterMenu } from './InboxSourceFilterMenu'
import { selectInboxSourceKeyLabel } from './inbox-source-label'
import { deleteArchivedEntries } from './session-board-owner-calls'
import { cachedAnswer, keepAnswer, placeInputs } from './inbox-cached-selectors'
import { useInboxFeed, useLocalBots } from './use-inbox-feed'
import type { FeedItem, FeedSource, InboxFeedContent } from './all-owner-feed-items'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }
const ARCHIVE_PAGE = 200

/** Pure Inbox feed layout: the filter, source chips, the merged list and the way to its archive. For fixtures, pass synthetic content. */
export function InboxFeedView({
  content,
  level,
  absent,
  archiveTruncated,
  onSettleBoard,
  onLevelChange,
  onSourceShownChange,
  onOpenArchive
}: {
  content: InboxFeedContent
  level: InboxSourceLevel
  absent: readonly FeedSource[]
  archiveTruncated: boolean
  onSettleBoard: (entry: SessionBoardEntry) => void
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
  onOpenArchive: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { items, archive, sources, hidden } = content
  const chips = sources.filter(({ source, count }) => count > 0 && !hidden.has(source.key))
  const [selected, setSelected] = useSelectedSource(chips)
  const hidesWaiting = sources.some(({ source, count }) => count > 0 && hidden.has(source.key))
  const filtered = selected ? items.filter((item) => item.source.key === selected) : items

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
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <InboxSourceChips
            chips={chips}
            total={items.length}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
        <InboxSourceFilterMenu
          level={level}
          sources={sources}
          hidden={hidden}
          absent={absent}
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
      {archive.length > 0 || archiveTruncated ? (
        <Button variant="ghost-muted" size="xs" className="self-center" onClick={onOpenArchive}>
          {t('sessionQuestions.archive', 'Archive')}
          <span className="tabular-nums">{`${archive.length}${archiveTruncated ? '+' : ''}`}</span>
          <ChevronRight />
        </Button>
      ) : null}
    </div>
  )
}

function absentLabels(state: AppState, bots: readonly Bot[], keys: readonly string[]): string {
  return JSON.stringify(keys.map((key) => selectInboxSourceKeyLabel(state, bots, key) ?? key))
}

/** Hidden sources the Inbox holds nothing of now, named as well as Orca still can. */
function useAbsentHiddenSources(content: InboxFeedContent): FeedSource[] {
  const bots = useLocalBots()
  const present = new Set(content.sources.map(({ source }) => source.key))
  const keysKey = JSON.stringify([...content.hidden].filter((key) => !present.has(key)))
  const labelsKey = useAppStore(
    useCallback(
      (state: AppState) => {
        const key = `absent\n${keysKey}`
        const inputs = [...placeInputs(state), bots]
        return (
          cachedAnswer(key, inputs) ??
          keepAnswer(key, inputs, absentLabels(state, bots, JSON.parse(keysKey)))
        )
      },
      [keysKey, bots]
    )
  )
  const keys: string[] = JSON.parse(keysKey)
  const labels: string[] = JSON.parse(labelsKey)
  return keys.map((key, index) => ({ key, label: labels[index] ?? key }))
}

/** The right sidebar's Inbox panel: what agent sessions in every local workspace and local bots need from their owner, and its archive. */
export default function SessionQuestionsPanel(): React.JSX.Element | null {
  const t = useTranslate()
  const [page, setPage] = useState<'feed' | 'archive'>('feed')
  const [archiveLimit, setArchiveLimit] = useState(ARCHIVE_PAGE)
  const feed = useInboxFeed({ archiveLimit })
  const absent = useAbsentHiddenSources(feed)
  const filter = useAppStore((state) => state.inboxSourceFilter)
  const setFilter = useAppStore((state) => state.setInboxSourceFilter)
  if (!feed.loaded) {
    return null
  }
  const onLevelChange = (level: InboxSourceLevel): void => setFilter({ ...filter, level })
  const onSourceShownChange = (key: string, shown: boolean): void =>
    setFilter(withInboxSourceShown(filter, key, shown))
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {page === 'archive' ? (
        <InboxArchiveView
          archive={feed.archive}
          archiveAll={feed.archiveAll}
          sources={feed.sources}
          hidden={feed.hidden}
          absent={absent}
          level={feed.level}
          truncated={feed.archiveTruncated}
          canShowOlder={archiveLimit < SESSION_BOARD_ARCHIVE_LIMIT_MAX}
          onShowOlder={() =>
            setArchiveLimit((limit) =>
              Math.min(limit + ARCHIVE_PAGE, SESSION_BOARD_ARCHIVE_LIMIT_MAX)
            )
          }
          onBack={() => {
            setPage('feed')
            setArchiveLimit(ARCHIVE_PAGE)
          }}
          onDelete={(ids) =>
            deleteArchivedEntries(LOCAL_TARGET, ids).then(
              () => true,
              (error: unknown) => {
                toast.error(
                  t('sessionQuestions.archiveDeleteFailed', 'Could not delete from the Inbox.'),
                  {
                    description: error instanceof Error ? error.message : String(error)
                  }
                )
                return false
              }
            )
          }
          onLevelChange={onLevelChange}
          onSourceShownChange={onSourceShownChange}
        />
      ) : (
        <InboxFeedView
          content={feed}
          level={feed.level}
          absent={absent}
          archiveTruncated={feed.archiveTruncated}
          onSettleBoard={feed.settle}
          onLevelChange={onLevelChange}
          onSourceShownChange={onSourceShownChange}
          onOpenArchive={() => setPage('archive')}
        />
      )}
    </div>
  )
}
