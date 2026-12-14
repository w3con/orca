import { Trash2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import {
  QUESTION_DISMISSED_NOTE,
  type SessionBoardEntry
} from '../../../../shared/session-board/session-board-entry'
import { cn } from '@/lib/class-names'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { INBOX_CARD_LINE, InboxCard, InboxMarkdown } from './InboxCard'
import { SessionBoardAvatar } from './SessionBoardAvatar'
import { SessionBoardCloseButton } from './SessionBoardCloseButton'

const LINE = cn(INBOX_CARD_LINE, 'text-muted-foreground')

/** When an archived entry was closed: what the archive is ordered by, its day headings and its cards' time. */
export function archivedAt(entry: SessionBoardEntry): number {
  return entry.closedAt ?? entry.updatedAt
}

function QuestionOutcome({ entry }: { entry: SessionBoardEntry }): React.JSX.Element {
  const t = useTranslate()
  if (entry.answerText) {
    return (
      <p className={LINE}>
        {t('sessionQuestions.archiveAnswer', 'Answer:')}{' '}
        <span className="text-foreground">{entry.answerText}</span>
      </p>
    )
  }
  if (entry.closeNote === QUESTION_DISMISSED_NOTE) {
    return (
      <p className={LINE}>
        {t('sessionQuestions.archiveDismissed', 'Archived without an answer.')}
      </p>
    )
  }
  return (
    <p className={LINE}>
      {entry.closeNote ? (
        <>
          {t('sessionQuestions.archiveClosedWith', 'Closed by the agent:')}{' '}
          <span className="text-foreground">{entry.closeNote}</span>
        </>
      ) : (
        t('sessionQuestions.archiveClosed', 'Closed by the agent.')
      )}
    </p>
  )
}

/** A card of the archive: the question with how it ended, or the note as it was read or taken back. */
export function SessionBoardArchiveCard({
  entry,
  hostId,
  session,
  deleting,
  onDelete
}: {
  entry: SessionBoardEntry
  /** The computer whose board holds the entry. */
  hostId: ExecutionHostId
  /** Where the entry came from, as the Inbox labels its source. */
  session: string
  deleting: boolean
  onDelete: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const at = archivedAt(entry)
  const action = (
    <SessionBoardCloseButton
      icon={Trash2}
      label={t('sessionQuestions.archiveDelete', 'Delete from the Inbox')}
      disabled={deleting}
      onClose={onDelete}
    />
  )
  return (
    <InboxCard
      quiet
      role="article"
      aria-label={entry.title}
      avatar={<SessionBoardAvatar kind={entry.kind} />}
      source={session}
      at={at}
      action={action}
      title={entry.title}
      workspaceId={entry.worktreeId}
      hostId={hostId}
    >
      {entry.kind === 'question' ? (
        <QuestionOutcome entry={entry} />
      ) : (
        <>
          {entry.body.trim() ? <InboxMarkdown text={entry.body} /> : null}
          {entry.state === 'removed' ? (
            <p className={LINE}>
              {t('sessionQuestions.archiveNoteTakenBack', 'The agent took this note back.')}
            </p>
          ) : null}
        </>
      )}
    </InboxCard>
  )
}
