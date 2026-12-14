import { useCallback, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { Bot } from '../../../../shared/bot-types'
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
import { InboxDayList } from './InboxDayList'
import { SessionNoteCard } from './SessionNoteCard'
import { SessionQuestionCard } from './SessionQuestionCard'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { InboxSourceChips, useSelectedSource } from './InboxSourceChips'
import { InboxSourceFilterMenu, inboxFilterRows } from './InboxSourceFilterMenu'
import { InboxPageHeader } from './InboxPageHeader'
import { InboxMarkAllReadButton, useInboxMarkAllRead } from './InboxMarkAllRead'
import { useInboxArchiveDelete } from './use-inbox-archive-delete'
import { selectInboxSourceKeyLabel } from './inbox-source-label'
import { deleteArchivedEntries } from './session-board-owner-calls'
import { cachedAnswer, keepAnswer, placeInputs } from './inbox-cached-selectors'
import { useInboxFeed, useLocalBots } from './use-inbox-feed'
import type { FeedItem, FeedSource, InboxFeedContent } from './all-owner-feed-items'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }
const ARCHIVE_PAGE = 200

/** Pure Inbox feed layout: the header with the filter, source chips and the merged list. For fixtures, pass synthetic content. */
export function InboxFeedView({
  content,
  level,
  absent,
  archiveTruncated,
  onSettleBoard,
  onLevelChange,
  onSourceShownChange,
  onOpenArchive,
  onDelete
}: {
  content: InboxFeedContent
  level: InboxSourceLevel
  absent: readonly FeedSource[]
  archiveTruncated: boolean
  onSettleBoard: (entry: SessionBoardEntry) => void
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
  onOpenArchive: () => void
  /** Deletes the Inbox entries only; resolves true once they are gone. */
  onDelete: (ids: readonly string[]) => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const { items, archive, archiveAll, sources, hidden } = content
  const { gone, remove, idsOf } = useInboxArchiveDelete(archiveAll, onDelete)
  const archived = archive.filter((item) => !gone.has(item.entry.id)).length
  const rows = inboxFilterRows(sources, sources, hidden, absent)
  const chips = rows.shown
  const [selected, setSelected] = useSelectedSource(chips)
  const hidesWaiting = sources.some(({ source, count }) => count > 0 && hidden.has(source.key))
  const filtered = selected ? items.filter((item) => item.source.key === selected) : items
  const markAll = useInboxMarkAllRead(filtered, LOCAL_TARGET, onSettleBoard)

  const renderItem = (item: FeedItem): React.JSX.Element => {
    if (item.kind === 'bot') {
      return <BotNeedsYouItemCard key={item.key} bot={item.bot} item={item.item} at={item.sortAt} />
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
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxPageHeader
        page="feed"
        actions={
          <>
            {markAll.ids.length > 0 ? (
              <InboxMarkAllReadButton
                count={markAll.ids.length}
                disabled={markAll.running}
                onMark={markAll.run}
              />
            ) : null}
            <InboxSourceFilterMenu
              level={level}
              shown={rows.shown}
              hidden={rows.hidden}
              onLevelChange={onLevelChange}
              onSourceShownChange={onSourceShownChange}
              archive={{ idsOf, onDelete: remove }}
            />
          </>
        }
      >
        {markAll.error ? (
          <p role="alert" className="text-xs text-destructive">
            {markAll.error}
          </p>
        ) : null}
        <InboxSourceChips
          chips={chips}
          total={items.length}
          selected={selected}
          onSelect={setSelected}
        />
      </InboxPageHeader>
      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-2">
        {filtered.length > 0 ? (
          <InboxDayList items={filtered} at={(item) => item.sortAt} render={renderItem} />
        ) : (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">
            {hidesWaiting
              ? t('sessionQuestions.shownEmpty', 'Nothing is waiting in the sources shown.')
              : t(
                  'sessionQuestions.allEmpty',
                  'Nothing is waiting for you across your workspaces.'
                )}
          </p>
        )}
      </div>
      {archived > 0 || archiveTruncated ? (
        <div className="flex shrink-0 justify-center border-t border-sidebar-border px-2 py-1.5">
          <Button variant="ghost-muted" size="xs" onClick={onOpenArchive}>
            {t('sessionQuestions.archive', 'Archive')}
            <span className="tabular-nums">{`${archived}${archiveTruncated ? '+' : ''}`}</span>
            <ChevronRight />
          </Button>
        </div>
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
  const onDelete = (ids: readonly string[]): Promise<boolean> =>
    deleteArchivedEntries(LOCAL_TARGET, ids).then(
      () => true,
      (error: unknown) => {
        toast.error(t('sessionQuestions.archiveDeleteFailed', 'Could not delete from the Inbox.'), {
          description: error instanceof Error ? error.message : String(error)
        })
        return false
      }
    )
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
          onDelete={onDelete}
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
          onDelete={onDelete}
        />
      )}
    </div>
  )
}
