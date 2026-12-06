import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { BotItemActivityCard } from '../bots/items/BotItemActivityCard'
import { BotItemMarkdown } from '../bots/items/BotItemMarkdown'
import { SessionBoardAvatar } from './SessionBoardAvatar'
import { SessionBoardCheck } from './SessionBoardCheck'
import { SessionBoardNoteHeading } from './SessionBoardNoteHeading'
import { markNoteRead, useOwnerAction } from './session-board-owner-calls'

/** An unread note: its words, and a checkbox that reads it into the archive. */
export function SessionNoteCard({
  entry,
  target,
  session,
  onSettled
}: {
  entry: SessionBoardEntry
  target: RuntimeClientTarget
  /** The session's name, shown beside the title for a note from a session that is not focused. */
  session?: string | null
  onSettled: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { doing, error, run } = useOwnerAction<'read'>(onSettled)
  return (
    <BotItemActivityCard
      role="article"
      aria-label={entry.title}
      data-session-note={entry.id}
      avatar={<SessionBoardAvatar kind="note" />}
      name={entry.title}
      heading={<SessionBoardNoteHeading title={entry.title} session={session} />}
      at={entry.createdAt}
    >
      {entry.body.trim() ? <BotItemMarkdown text={entry.body} /> : null}
      <SessionBoardCheck
        label={t('sessionQuestions.markRead', 'Mark read')}
        checked={doing === 'read'}
        disabled={doing !== null}
        onCheck={() => run('read', () => markNoteRead(target, entry.id))}
      />
      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </BotItemActivityCard>
  )
}
