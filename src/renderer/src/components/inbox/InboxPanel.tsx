import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { OWNER_INBOX_ARCHIVE_LIMIT_MAX } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { InboxArchiveView } from './InboxArchiveView'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { InboxNoteCard } from './InboxNoteCard'
import { InboxQuestionCard } from './InboxQuestionCard'
import { InboxMarkAllReadButton, useInboxMarkAllRead } from './InboxMarkAllRead'
import { InboxPage } from './InboxPage'
import { InboxReadFailed } from './InboxReadFailed'
import { useInboxArchiveDelete } from './use-inbox-archive-delete'
import { inboxOwnerActions, type InboxOwnerActions } from './inbox-owner-actions'
import { useInboxFeed, type InboxFeed } from './use-inbox-feed'
import type { FeedItem } from './all-owner-feed-items'

const ARCHIVE_PAGE = 200

/** The Inbox feed page: what waits, newest first. For fixtures, pass synthetic content. */
export function InboxFeedView({
  feed,
  actions,
  archived,
  onOpenArchive
}: {
  feed: Pick<InboxFeed, 'items' | 'archiveTruncated'>
  actions: InboxOwnerActions
  /** Archived entries not deleted since the last read. */
  archived: number
  onOpenArchive: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { items, archiveTruncated } = feed
  const markAll = useInboxMarkAllRead(items, actions.readNotes)

  const renderItem = (item: FeedItem): React.JSX.Element => {
    if (item.kind === 'bot') {
      return (
        <BotNeedsYouItemCard
          key={item.key}
          bot={item.bot}
          item={item.item}
          chat={item.chat}
          at={item.sortAt}
          onAnswer={(text) => actions.answerBot(item, text)}
          onCancel={() => actions.cancelBot(item)}
        />
      )
    }
    return item.entry.kind === 'question' ? (
      <InboxQuestionCard
        key={item.key}
        entry={item.entry}
        session={item.label}
        onAnswer={(text) => actions.answer(item, text)}
        onDismiss={() => actions.dismiss(item)}
      />
    ) : (
      <InboxNoteCard
        key={item.key}
        entry={item.entry}
        session={item.label}
        onRead={() => actions.read(item)}
      />
    )
  }

  return (
    <InboxPage
      page="feed"
      actions={
        markAll.count > 0 ? (
          <InboxMarkAllReadButton
            count={markAll.count}
            disabled={markAll.running}
            onMark={markAll.run}
          />
        ) : null
      }
      notice={
        markAll.error ? (
          <p role="alert" className="text-xs text-destructive">
            {markAll.error}
          </p>
        ) : null
      }
      items={items}
      at={(item) => item.sortAt}
      render={renderItem}
      empty={t('inbox.allEmpty', 'Nothing is waiting for you across your workspaces.')}
      bottom={
        archived > 0 || archiveTruncated ? (
          <div className="flex shrink-0 justify-center border-t border-sidebar-border px-2 py-1.5">
            <Button variant="ghost-muted" size="xs" onClick={onOpenArchive}>
              {t('inbox.archive', 'Archive')}
              <span className="tabular-nums">{`${archived}${archiveTruncated ? '+' : ''}`}</span>
              <ChevronRight />
            </Button>
          </div>
        ) : null
      }
    />
  )
}

/** The right sidebar's Inbox panel: what agent sessions on this computer need from their owner, and its archive. */
export default function InboxPanel(): React.JSX.Element | null {
  const t = useTranslate()
  const [page, setPage] = useState<'feed' | 'archive'>('feed')
  const [archiveLimit, setArchiveLimit] = useState(ARCHIVE_PAGE)
  const feed = useInboxFeed(archiveLimit)
  const actions = inboxOwnerActions(t)
  const deletes = useInboxArchiveDelete(feed.archive, actions.deleteArchived)
  if (!feed.loaded) {
    return feed.failed ? <InboxReadFailed /> : null
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {page === 'archive' ? (
        <InboxArchiveView
          archive={feed.archive}
          deletes={deletes}
          truncated={feed.archiveTruncated}
          canShowOlder={archiveLimit < OWNER_INBOX_ARCHIVE_LIMIT_MAX}
          onShowOlder={() =>
            setArchiveLimit((limit) =>
              Math.min(limit + ARCHIVE_PAGE, OWNER_INBOX_ARCHIVE_LIMIT_MAX)
            )
          }
          onBack={() => {
            setPage('feed')
            setArchiveLimit(ARCHIVE_PAGE)
          }}
        />
      ) : (
        <InboxFeedView
          feed={feed}
          actions={actions}
          archived={feed.archive.filter((item) => !deletes.gone.has(item.key)).length}
          onOpenArchive={() => setPage('archive')}
        />
      )}
    </div>
  )
}
