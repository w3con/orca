import { Check } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { InboxCard, InboxMarkdown } from './InboxCard'
import { InboxAvatar } from './InboxAvatar'
import { inboxModelLabel } from './inbox-model-label'
import { InboxCloseButton } from './InboxCloseButton'
import { useOwnerAction } from './use-owner-action'

/** An unread note: its words, and a check at its top right that reads it into the archive. */
export function InboxNoteCard({
  entry,
  session,
  onRead
}: {
  entry: OwnerInboxEntry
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
      data-inbox-note={entry.id}
      avatar={<InboxAvatar kind="note" />}
      source={session}
      model={inboxModelLabel(entry)}
      at={entry.createdAt}
      title={entry.title}
      workspaceId={entry.worktreeId}
      action={
        <InboxCloseButton
          icon={Check}
          label={t('inbox.markRead', 'Mark read')}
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
