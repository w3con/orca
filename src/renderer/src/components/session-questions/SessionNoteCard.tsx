import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { InboxCard, InboxMarkdown } from './InboxCard'
import { SessionBoardAvatar } from './SessionBoardAvatar'
import { SessionBoardCheck } from './SessionBoardCheck'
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
  /** Where the note came from, as the Inbox labels its source. */
  session: string
  onSettled: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { doing, error, run } = useOwnerAction<'read'>(onSettled)
  return (
    <InboxCard
      role="article"
      aria-label={entry.title}
      data-session-note={entry.id}
      avatar={<SessionBoardAvatar kind="note" />}
      source={session}
      at={entry.createdAt}
      title={entry.title}
      workspaceId={entry.worktreeId}
    >
      {entry.body.trim() ? <InboxMarkdown text={entry.body} /> : null}
      <SessionBoardCheck
        label={t('sessionQuestions.markRead', 'Mark read')}
        checked={doing === 'read'}
        disabled={doing !== null}
        onCheck={() => run('read', () => markNoteRead(target, entry.id))}
      />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </InboxCard>
  )
}
