import { Check } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { InboxCard, InboxMarkdown } from './InboxCard'
import { SessionBoardAvatar } from './SessionBoardAvatar'
import { SessionBoardCloseButton } from './SessionBoardCloseButton'
import { useOwnerAction } from './use-owner-action'

/** An unread note: its words, and a check at its top right that reads it into the archive. */
export function SessionNoteCard({
  entry,
  hostId,
  session,
  onRead
}: {
  entry: SessionBoardEntry
  /** The computer whose board holds the note. */
  hostId: ExecutionHostId
  /** Where the note came from, as the Inbox labels its source. */
  session: string
  onRead: () => Promise<unknown>
}): React.JSX.Element {
  const t = useTranslate()
  const { doing, error, run } = useOwnerAction<'read'>()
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
      hostId={hostId}
      action={
        <SessionBoardCloseButton
          icon={Check}
          label={t('sessionQuestions.markRead', 'Mark read')}
          disabled={doing !== null}
          onClose={() => run('read', onRead)}
        />
      }
    >
      {entry.body.trim() ? <InboxMarkdown text={entry.body} /> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </InboxCard>
  )
}
