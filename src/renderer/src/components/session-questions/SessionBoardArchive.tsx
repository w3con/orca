import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import type { BoardFeedItem, InboxFeedContent } from './all-owner-feed-items'
import { inboxSourceCounts, type InboxSourceCount } from './inbox-source-counts'
import { inboxFilterRows } from './InboxSourceFilterMenu'
import { InboxPage, useChipSelection, type InboxFilterControls } from './InboxPage'
import { archivedAt, SessionBoardArchiveCard } from './SessionBoardArchiveCard'
import type { InboxArchiveDeletes } from './use-inbox-archive-delete'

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
  content,
  filter,
  deletes,
  truncated,
  canShowOlder,
  onShowOlder,
  onBack
}: {
  /** `archive`: archived entries of the sources shown; `archiveAll`: hidden ones too, for the filter's deletes. */
  content: Pick<InboxFeedContent, 'archive' | 'archiveAll' | 'sources' | 'hidden'>
  filter: InboxFilterControls
  deletes: InboxArchiveDeletes
  truncated: boolean
  canShowOlder: boolean
  onShowOlder: () => void
  onBack: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { archive, archiveAll, sources, hidden } = content
  const { deleting, gone, remove } = deletes
  const kept = gone.size > 0 ? archive.filter((item) => !gone.has(item.key)) : archive
  const rows = inboxFilterRows(
    countsNamedAs(
      archiveAll.filter((item) => !gone.has(item.key)),
      sources
    ),
    sources,
    hidden,
    filter.absent
  )
  const selection = useChipSelection(rows.shown, kept)

  return (
    <InboxPage
      page="archive"
      onBack={onBack}
      rows={rows}
      filter={filter}
      deletes={deletes}
      selection={selection}
      total={kept.length}
      at={(item) => archivedAt(item.entry)}
      render={(item) => (
        <SessionBoardArchiveCard
          key={item.key}
          entry={item.entry}
          hostId={item.host.hostId}
          session={item.label}
          deleting={deleting.has(item.key)}
          onDelete={() => remove([item.key])}
        />
      )}
      empty={t('sessionQuestions.archiveEmpty', 'The archive is empty.')}
      footer={
        truncated ? (
          <div className="flex items-center gap-2 px-2 text-2xs text-muted-foreground">
            <p>{t('sessionQuestions.archiveTruncated', 'Older entries are not shown.')}</p>
            {canShowOlder ? (
              <Button variant="link-muted" size="inlineInherit" onClick={onShowOlder}>
                {t('sessionQuestions.archiveShowOlder', 'Show older')}
              </Button>
            ) : null}
          </div>
        ) : null
      }
    />
  )
}
