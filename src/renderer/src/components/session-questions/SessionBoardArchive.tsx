import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import type { InboxSourceLevel } from '../../../../shared/session-board/inbox-source-filter'
import {
  inboxSourceCounts,
  type BoardFeedItem,
  type FeedSource,
  type InboxSourceCount
} from './all-owner-feed-items'
import { InboxSourceChips, useSelectedSource } from './InboxSourceChips'
import { InboxSourceFilterMenu, inboxFilterRows } from './InboxSourceFilterMenu'
import { InboxPageHeader } from './InboxPageHeader'
import { archivedAt, SessionBoardArchiveCard } from './SessionBoardArchiveCard'
import { InboxDayList } from './InboxDayList'
import { useInboxArchiveDelete } from './use-inbox-archive-delete'

/** Counts of `items` by source, named as the feed names them, so a source reads the same on both pages. */
function countsNamedAs(
  items: readonly BoardFeedItem[],
  sources: readonly InboxSourceCount[]
): InboxSourceCount[] {
  const named = new Map(sources.map(({ source }) => [source.key, source]))
  return inboxSourceCounts(items).map(({ source, count }) => ({
    source: named.get(source.key) ?? source,
    count
  }))
}

/** The Inbox's archive page: what the owner dealt with, or an agent took back, newest first, by source. */
export function InboxArchiveView({
  archive,
  archiveAll,
  sources,
  hidden,
  absent,
  level,
  truncated,
  canShowOlder,
  onShowOlder,
  onBack,
  onDelete,
  onLevelChange,
  onSourceShownChange
}: {
  /** Archived entries of the sources shown. */
  archive: readonly BoardFeedItem[]
  /** Archived entries of every source, hidden ones too, for the filter's deletes. */
  archiveAll: readonly BoardFeedItem[]
  sources: readonly InboxSourceCount[]
  hidden: ReadonlySet<string>
  absent: readonly FeedSource[]
  level: InboxSourceLevel
  truncated: boolean
  canShowOlder: boolean
  onShowOlder: () => void
  onBack: () => void
  /** Deletes the Inbox entries only; resolves true once they are gone. */
  onDelete: (ids: readonly string[]) => Promise<boolean>
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { deleting, gone, remove, idsOf } = useInboxArchiveDelete(archiveAll, onDelete)
  const kept = gone.size > 0 ? archive.filter((item) => !gone.has(item.entry.id)) : archive
  const rows = inboxFilterRows(
    countsNamedAs(
      archiveAll.filter((item) => !gone.has(item.entry.id)),
      sources
    ),
    sources,
    hidden,
    absent
  )
  const chips = rows.shown
  const [selected, setSelected] = useSelectedSource(chips)
  const shown = selected ? kept.filter((item) => item.source.key === selected) : kept

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxPageHeader
        page="archive"
        onBack={onBack}
        actions={
          <InboxSourceFilterMenu
            level={level}
            shown={rows.shown}
            hidden={rows.hidden}
            onLevelChange={onLevelChange}
            onSourceShownChange={onSourceShownChange}
            archive={{ idsOf, onDelete: remove }}
          />
        }
      >
        <InboxSourceChips
          chips={chips}
          total={kept.length}
          selected={selected}
          onSelect={setSelected}
        />
      </InboxPageHeader>
      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-2">
        {shown.length > 0 ? (
          <InboxDayList
            items={shown}
            at={(item) => archivedAt(item.entry)}
            render={(item) => (
              <SessionBoardArchiveCard
                key={item.key}
                entry={item.entry}
                session={item.label}
                deleting={deleting.has(item.entry.id)}
                onDelete={() => remove([item.entry.id])}
              />
            )}
          />
        ) : (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">
            {t('sessionQuestions.archiveEmpty', 'The archive is empty.')}
          </p>
        )}
        {truncated ? (
          <div className="flex items-center gap-2 px-2">
            <p className="text-xs text-muted-foreground">
              {t('sessionQuestions.archiveTruncated', 'Older entries are not shown.')}
            </p>
            {canShowOlder ? (
              <Button variant="link-muted" size="inline" onClick={onShowOlder}>
                {t('sessionQuestions.archiveShowOlder', 'Show older')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
