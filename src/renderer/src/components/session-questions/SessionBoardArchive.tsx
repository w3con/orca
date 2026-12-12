import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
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
import { InboxSourceFilterMenu } from './InboxSourceFilterMenu'
import { SessionBoardArchiveCard } from './SessionBoardArchiveCard'
import { SessionBoardList } from './SessionBoardList'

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
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set())
  // Deleted ids stay hidden until the re-read without them lands.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const kept = gone.size > 0 ? archive.filter((item) => !gone.has(item.entry.id)) : archive
  const chips = inboxSourceCounts(kept)
  const [selected, setSelected] = useSelectedSource(chips)
  const shown = selected ? kept.filter((item) => item.source.key === selected) : kept
  const remove = (ids: readonly string[]): void => {
    setDeleting((held) => new Set([...held, ...ids]))
    void onDelete(ids).then((deleted) => {
      if (deleted) {
        setGone((held) => new Set([...held, ...ids]))
      }
      setDeleting((held) => new Set([...held].filter((id) => !ids.includes(id))))
    })
  }
  const idsOf = (sourceKey: string): readonly string[] =>
    archiveAll
      .filter((item) => item.source.key === sourceKey && !gone.has(item.entry.id))
      .map((item) => item.entry.id)

  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="-ml-1" onClick={onBack}>
          <ChevronLeft />
          {t('sessionQuestions.backToInbox', 'Inbox')}
        </Button>
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {t('sessionQuestions.archive', 'Archive')}
        </span>
        <InboxSourceFilterMenu
          level={level}
          sources={sources}
          hidden={hidden}
          absent={absent}
          onLevelChange={onLevelChange}
          onSourceShownChange={onSourceShownChange}
          archive={{ idsOf, onDelete: remove }}
        />
      </div>
      <InboxSourceChips
        chips={chips}
        total={kept.length}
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
              onDelete={() => remove([item.entry.id])}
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
    </div>
  )
}
