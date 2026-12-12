import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import type { InboxSourceLevel } from '../../../../shared/session-board/inbox-source-filter'
import {
  inboxSourceCounts,
  type BoardFeedItem,
  type FeedSource,
  type InboxSourceCount
} from './all-owner-feed-items'
import { InboxSourceChips, useSelectedSource } from './InboxSourceChips'
import { InboxSourceFilterMenu } from './InboxSourceFilterMenu'
import { SessionBoardArchiveCard } from './SessionBoardArchiveCard'
import { SessionBoardList } from './SessionBoardList'

/** The Inbox's archive page: what the owner dealt with, or an agent took back, newest first, by source. */
export function InboxArchiveView({
  archive,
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
  sources: readonly InboxSourceCount[]
  hidden: ReadonlySet<string>
  absent: readonly FeedSource[]
  level: InboxSourceLevel
  truncated: boolean
  canShowOlder: boolean
  onShowOlder: () => void
  onBack: () => void
  /** Deletes the Inbox entries only; resolves once they are gone. */
  onDelete: (ids: readonly string[]) => Promise<void>
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const chips = inboxSourceCounts(archive)
  const [selected, setSelected] = useSelectedSource(chips)
  const shown = selected ? archive.filter((item) => item.source.key === selected) : archive
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const remove = (ids: readonly string[]): Promise<void> => {
    setDeleting((held) => new Set([...held, ...ids]))
    return onDelete(ids).finally(() =>
      setDeleting((held) => new Set([...held].filter((id) => !ids.includes(id))))
    )
  }
  const deleteShown = (): void => {
    void remove(shown.map((item) => item.entry.id)).finally(() => setConfirming(false))
  }

  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="-ml-1" onClick={onBack}>
          <ChevronLeft />
          {t('sessionQuestions.backToInbox', 'Inbox')}
        </Button>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
          {t('sessionQuestions.archive', 'Archive')}
        </span>
        {shown.length > 0 ? (
          <Button
            variant="ghost-muted-destructive"
            size="sm"
            disabled={deleting.size > 0}
            onClick={() => setConfirming(true)}
          >
            {t('sessionQuestions.archiveDeleteShown', 'Delete shown')}
          </Button>
        ) : null}
        <InboxSourceFilterMenu
          level={level}
          sources={sources}
          hidden={hidden}
          absent={absent}
          onLevelChange={onLevelChange}
          onSourceShownChange={onSourceShownChange}
        />
      </div>
      <InboxSourceChips
        chips={chips}
        total={archive.length}
        selected={selected}
        onSelect={setSelected}
      />
      {shown.length > 0 ? (
        <SessionBoardList>
          {shown.map((item) => (
            <SessionBoardArchiveCard
              key={item.key}
              entry={item.entry}
              session={item.label}
              deleting={deleting.has(item.entry.id)}
              onDelete={() => void remove([item.entry.id])}
            />
          ))}
        </SessionBoardList>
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
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent size="compact">
          <DialogHeader>
            <DialogTitle>
              {t('sessionQuestions.archiveDeleteTitle', 'Delete {{count}} archived entries?', {
                count: shown.length,
                defaultValue_one: 'Delete {{count}} archived entry?'
              })}
            </DialogTitle>
            <DialogDescription>
              {t(
                'sessionQuestions.archiveDeleteDescription',
                'They leave the Inbox for good. The agents and their chats keep everything.'
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              {t('sessionQuestions.archiveDeleteCancel', 'Cancel')}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleting.size > 0}
              onClick={deleteShown}
            >
              {t('sessionQuestions.archiveDeleteConfirm', 'Delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
