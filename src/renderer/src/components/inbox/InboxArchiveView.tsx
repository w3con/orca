import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { InboxPage } from './InboxPage'
import { archivedAt, InboxArchiveCard } from './InboxArchiveCard'
import type { InboxEntryFeedItem } from './all-owner-feed-items'
import type { InboxArchiveDeletes } from './use-inbox-archive-delete'

/** The Inbox's archive page: what the owner dealt with, or an agent took back, newest first. */
export function InboxArchiveView({
  archive,
  deletes,
  truncated,
  canShowOlder,
  onShowOlder,
  onBack
}: {
  archive: readonly InboxEntryFeedItem[]
  deletes: InboxArchiveDeletes
  truncated: boolean
  canShowOlder: boolean
  onShowOlder: () => void
  onBack: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { deleting, gone, remove } = deletes
  const kept = gone.size > 0 ? archive.filter((item) => !gone.has(item.key)) : archive
  return (
    <InboxPage
      page="archive"
      onBack={onBack}
      items={kept}
      at={(item) => archivedAt(item.entry)}
      render={(item) => (
        <InboxArchiveCard
          key={item.key}
          entry={item.entry}
          session={item.label}
          deleting={deleting.has(item.key)}
          onDelete={() => remove([item.key])}
        />
      )}
      empty={t('inbox.archiveEmpty', 'The archive is empty.')}
      footer={
        truncated ? (
          <div className="flex items-center gap-2 px-2 text-2xs text-muted-foreground">
            <p>{t('inbox.archiveTruncated', 'Older entries are not shown.')}</p>
            {canShowOlder ? (
              <Button variant="link-muted" size="inlineInherit" onClick={onShowOlder}>
                {t('inbox.archiveShowOlder', 'Show older')}
              </Button>
            ) : null}
          </div>
        ) : null
      }
    />
  )
}
