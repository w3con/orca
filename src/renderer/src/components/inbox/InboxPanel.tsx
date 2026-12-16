import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { OWNER_INBOX_ARCHIVE_LIMIT_MAX } from '../../../../shared/owner-inbox/owner-inbox-entry'
import {
  withInboxSourceShown,
  type InboxSourceFilter
} from '../../../../shared/owner-inbox/inbox-source-filter'
import { InboxArchiveView } from './InboxArchiveView'
import { InboxNoteCard } from './InboxNoteCard'
import { InboxQuestionCard } from './InboxQuestionCard'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { inboxFilterRows } from './InboxSourceFilterMenu'
import { InboxMarkAllReadButton, useInboxMarkAllRead } from './InboxMarkAllRead'
import { InboxPopOutButton } from './InboxPopOutButton'
import { canOpenInboxPopout } from './can-open-inbox-popout'
import { InboxReadFailed } from './InboxReadFailed'
import { InboxPage, useChipSelection, type InboxFilterControls } from './InboxPage'
import { useInboxArchiveDelete, type InboxArchiveDeletes } from './use-inbox-archive-delete'
import { selectInboxAbsentSourceLabel } from './inbox-source-label'
import { inboxOwnerActions, type InboxOwnerActions } from './inbox-owner-actions'
import { retryInboxEntries } from './inbox-entry-store'
import { useInboxFeed, type InboxFeed } from './use-inbox-feed'
import type { FeedItem, FeedSource, InboxFeedContent } from './all-owner-feed-items'

/** Archived entries read per page of the archive. */
export const ARCHIVE_PAGE = 200

/** The Inbox feed page: what waits, newest first, by source. For fixtures, pass synthetic content. */
export function InboxFeedView({
  content,
  filter,
  deletes,
  actions,
  archiveTruncated,
  onOpenArchive,
  onPopOut
}: {
  content: InboxFeedContent
  filter: InboxFilterControls
  deletes: InboxArchiveDeletes
  actions: InboxOwnerActions
  archiveTruncated: boolean
  onOpenArchive: () => void
  /** Opens the Inbox in its own window; omitted where there is none to open, or in that window itself. */
  onPopOut?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { items, archive, sources, hidden } = content
  const archived = archive.filter((item) => !deletes.gone.has(item.key)).length
  const rows = inboxFilterRows(sources, sources, hidden, filter.absent)
  const selection = useChipSelection(rows.shown, items)
  const hidesWaiting = sources.some(({ source, count }) => count > 0 && hidden.has(source.key))
  const markAll = useInboxMarkAllRead(selection.shown, actions.readNotes)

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
        hostId={item.host.hostId}
        session={item.label}
        onAnswer={(text) => actions.answer(item, text)}
        onDismiss={() => actions.dismiss(item)}
      />
    ) : (
      <InboxNoteCard
        key={item.key}
        entry={item.entry}
        hostId={item.host.hostId}
        session={item.label}
        onRead={() => actions.read(item)}
      />
    )
  }

  return (
    <InboxPage
      page="feed"
      actions={
        <>
          {markAll.count > 0 ? (
            <InboxMarkAllReadButton
              count={markAll.count}
              disabled={markAll.running}
              onMark={markAll.run}
            />
          ) : null}
          {onPopOut ? <InboxPopOutButton onPopOut={onPopOut} /> : null}
        </>
      }
      notice={
        markAll.error ? (
          <p role="alert" className="text-xs text-destructive">
            {markAll.error}
          </p>
        ) : null
      }
      rows={rows}
      filter={filter}
      deletes={deletes}
      selection={selection}
      total={items.length}
      at={(item) => item.sortAt}
      render={renderItem}
      empty={
        hidesWaiting
          ? t('inbox.shownEmpty', 'Nothing is waiting in the sources shown.')
          : t('inbox.allEmpty', 'Nothing is waiting for you across your workspaces.')
      }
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

/** Hidden sources the Inbox holds nothing of now, named as the feed names them. */
function useAbsentHiddenSources(feed: InboxFeed): FeedSource[] {
  const t = useTranslate()
  const present = new Set(feed.sources.map(({ source }) => source.key))
  const keys = [...feed.hidden].filter((key) => !present.has(key))
  const words = {
    noWorkspace: t('inbox.noWorkspace', 'No workspace'),
    session: t('inbox.absentSession', 'Agent session'),
    unknown: t('inbox.absentSource', 'No longer in Orca')
  }
  const labels = useAppStore(
    useShallow((state) =>
      keys.map((key) => selectInboxAbsentSourceLabel(state, feed.bots, key, words, t))
    )
  )
  return keys.map((key, index) => ({ key, label: labels[index] }))
}

/** What the Inbox page shows and does: read in this window, or relayed from the main window into the Inbox window. */
export type InboxPanelModel = {
  feed: Omit<InboxFeed, 'bots'>
  absent: readonly FeedSource[]
  savedFilter: InboxSourceFilter
  setSourceFilter: (filter: InboxSourceFilter) => void
  archiveLimit: number
  setArchiveLimit: (limit: number) => void
  retryRead: () => void
  actions: InboxOwnerActions
}

/** The Inbox page's model from this window's own hosts and stores. */
export function useInboxPanelModel(): InboxPanelModel {
  const t = useTranslate()
  const [archiveLimit, setArchiveLimit] = useState(ARCHIVE_PAGE)
  const feed = useInboxFeed(archiveLimit)
  const absent = useAbsentHiddenSources(feed)
  const savedFilter = useAppStore((state) => state.inboxSourceFilter)
  const setSourceFilter = useAppStore((state) => state.setInboxSourceFilter)
  return {
    feed,
    absent,
    savedFilter,
    setSourceFilter,
    archiveLimit,
    setArchiveLimit,
    retryRead: retryInboxEntries,
    actions: inboxOwnerActions(t)
  }
}

/** The Inbox page, the feed or its archive, over a model that may come from another window. */
export function InboxPanelView({
  model,
  onPopOut
}: {
  model: InboxPanelModel
  onPopOut?: () => void
}): React.JSX.Element | null {
  const [page, setPage] = useState<'feed' | 'archive'>('feed')
  const { feed, absent, savedFilter, setSourceFilter, archiveLimit, setArchiveLimit, actions } =
    model
  const deletes = useInboxArchiveDelete(feed.archiveAll, actions.deleteArchived)
  if (!feed.loaded) {
    return feed.failed ? <InboxReadFailed onRetry={model.retryRead} /> : null
  }
  const filter: InboxFilterControls = {
    level: feed.level,
    absent,
    onLevelChange: (level) => setSourceFilter({ ...savedFilter, level }),
    onSourceShownChange: (key, shown) =>
      setSourceFilter(withInboxSourceShown(savedFilter, key, shown))
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {page === 'archive' ? (
        <InboxArchiveView
          content={feed}
          filter={filter}
          deletes={deletes}
          truncated={feed.archiveTruncated}
          canShowOlder={archiveLimit < OWNER_INBOX_ARCHIVE_LIMIT_MAX}
          onShowOlder={() =>
            setArchiveLimit(Math.min(archiveLimit + ARCHIVE_PAGE, OWNER_INBOX_ARCHIVE_LIMIT_MAX))
          }
          onBack={() => {
            setPage('feed')
            setArchiveLimit(ARCHIVE_PAGE)
          }}
        />
      ) : (
        <InboxFeedView
          content={feed}
          filter={filter}
          deletes={deletes}
          actions={actions}
          archiveTruncated={feed.archiveTruncated}
          onOpenArchive={() => setPage('archive')}
          onPopOut={onPopOut}
        />
      )}
    </div>
  )
}

const openInboxPopout = (): void => void window.api.inboxPopout.open()

/** The right sidebar's Inbox panel: what agent sessions and bots on this computer and the owner's paired servers
 *  need from their owner, and its archive. */
export default function InboxPanel(): React.JSX.Element | null {
  const model = useInboxPanelModel()
  return (
    <InboxPanelView model={model} onPopOut={canOpenInboxPopout() ? openInboxPopout : undefined} />
  )
}
