import { useId, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { BotFoldChevron } from '../bots/BotFoldChevron'
import { SessionBoardArchiveCard } from './SessionBoardArchiveCard'
import { SessionBoardList } from './SessionBoardList'

/** What the focused session's owner dealt with, or the agent took back: folded until opened, newest first. */
export function SessionBoardArchive({
  entries,
  truncated,
  nameOf
}: {
  entries: readonly SessionBoardEntry[]
  truncated: boolean
  nameOf: (entry: SessionBoardEntry) => string
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  if (entries.length === 0) {
    return null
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
          {entries.length}
        </span>
      </button>
      {open ? (
        <div id={bodyId}>
          <SessionBoardList>
            {entries.map((entry) => (
              <SessionBoardArchiveCard
                key={entry.id}
                entry={entry}
                session={nameOf(entry)}
                showSession={false}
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
