import { Trash2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import {
  isDismissedQuestion,
  type QuestionEntry,
  type OwnerInboxEntry
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import { cn } from '@/lib/class-names'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { INBOX_CARD_LINE, InboxCard, InboxMarkdown } from './InboxCard'
import { InboxAvatar } from './InboxAvatar'
import { inboxModelLabel } from './inbox-model-label'
import { InboxCloseButton } from './InboxCloseButton'

const LINE = cn(INBOX_CARD_LINE, 'text-muted-foreground')

/** When an archived entry was closed: what the archive is ordered by, its day headings and its cards' time. */
export function archivedAt(entry: OwnerInboxEntry): number {
  return entry.closedAt ?? entry.updatedAt
}

function QuestionOutcome({ entry }: { entry: QuestionEntry }): React.JSX.Element {
  const t = useTranslate()
  if (entry.answerText) {
    return (
      <p className={LINE}>
        {t('inbox.archiveAnswer', 'Answer:')}{' '}
        <span className="text-foreground">{entry.answerText}</span>
      </p>
    )
  }
  if (isDismissedQuestion(entry)) {
    return <p className={LINE}>{t('inbox.archiveDismissed', 'Archived without an answer.')}</p>
  }
  return (
    <p className={LINE}>
      {entry.closeNote ? (
        <>
          {t('inbox.archiveClosedWith', 'Closed by the agent:')}{' '}
          <span className="text-foreground">{entry.closeNote}</span>
        </>
      ) : (
        t('inbox.archiveClosed', 'Closed by the agent.')
      )}
    </p>
  )
}

/** A card of the archive: the question with how it ended, or the note as it was read or taken back. */
export function InboxArchiveCard({
  entry,
  hostId,
  session,
  deleting,
  onDelete
}: {
  entry: OwnerInboxEntry
  /** The computer whose inbox holds the entry. */
  hostId: ExecutionHostId
  /** Where the entry came from, as the Inbox labels its source. */
  session: string
  deleting: boolean
  onDelete: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const at = archivedAt(entry)
  const action = (
    <InboxCloseButton
      icon={Trash2}
      label={t('inbox.archiveDelete', 'Delete from the Inbox')}
      disabled={deleting}
      onClose={onDelete}
    />
  )
  return (
    <InboxCard
      quiet
      role="article"
      aria-label={entry.title}
      avatar={<InboxAvatar kind={entry.kind} />}
      source={session}
      model={inboxModelLabel(entry)}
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
              {t('inbox.archiveNoteTakenBack', 'The agent took this note back.')}
            </p>
          ) : null}
        </>
      )}
    </InboxCard>
  )
}
