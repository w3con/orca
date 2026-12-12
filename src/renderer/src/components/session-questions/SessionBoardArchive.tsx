import { useId, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { BotFoldChevron } from '../bots/BotFoldChevron'
import type { BoardFeedItem } from './all-owner-feed-items'
import { SessionBoardArchiveCard } from './SessionBoardArchiveCard'
import { SessionBoardList } from './SessionBoardList'

/** What the owner dealt with, or an agent took back: folded until opened, newest first. */
export function SessionBoardArchive({
  items,
  truncated
}: {
  items: readonly BoardFeedItem[]
  truncated: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  if (items.length === 0) {
    // A filter can leave nothing shown while older entries of its source were cut.
    return truncated ? (
      <p className="px-2 text-xs text-muted-foreground">
        {t('sessionQuestions.archiveTruncated', 'Older entries are not shown.')}
      </p>
    ) : null
  }
  return (
    <section className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex w-fit items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        onClick={() => setOpen(!open)}
      >
        <BotFoldChevron open={open} className="size-3.5" />
        {t('sessionQuestions.archive', 'Archive')}
        <span aria-hidden className="font-normal tabular-nums">
          {items.length}
        </span>
      </button>
      {open ? (
        <div id={bodyId}>
          <SessionBoardList>
            {items.map((item) => (
              <SessionBoardArchiveCard
                key={item.key}
                entry={item.entry}
                session={item.source.label}
              />
            ))}
          </SessionBoardList>
          {truncated ? (
            <p className="px-2 pt-1 text-xs text-muted-foreground">
              {t('sessionQuestions.archiveTruncated', 'Older entries are not shown.')}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
