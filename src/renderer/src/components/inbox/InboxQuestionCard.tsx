import { useMemo, useState } from 'react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { botItemQuestionShape } from '../../../../shared/bots/bot-item-ask'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { QuestionEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { BotItemNeedsYouTag } from '../bots/items/BotItemNeedsYouTag'
import { BotItemQuestionLines } from '../bots/items/BotItemQuestionLines'
import { INBOX_CARD_REPLIES, InboxCard, InboxMarkdown } from './InboxCard'
import { InboxAnswerField } from './InboxAnswerField'
import { InboxAvatar } from './InboxAvatar'
import { InboxCloseButton } from './InboxCloseButton'
import { questionRefusalCode } from './inbox-owner-calls'
import { useOwnerAction } from './use-owner-action'

function useQuestionShape(entry: QuestionEntry) {
  return useMemo(() => {
    const asked = botItemQuestionShape({
      ask: entry.ask ?? { questions: [{ prompt: entry.title, options: [] }] }
    })
    // The card draws the body itself, above the replies.
    return { body: '', decisions: asked.decisions.slice(0, 1) }
  }, [entry.ask, entry.title])
}

/** The refusals the host gives for its own reasons, in the owner's words; any other failure shows as it came. */
function refusalOf(failure: unknown, t: Translate): unknown {
  const code = questionRefusalCode(failure)
  if (code === 'question_changed') {
    return new Error(
      t(
        'inbox.questionChanged',
        'The agent changed this question. Read it again, then send; your text is kept.'
      )
    )
  }
  return code === 'asker_unavailable'
    ? new Error(
        t(
          'inbox.askerUnavailable',
          'The agent that asked is no longer running here, so it cannot get your answer. The question stays open.'
        )
      )
    : failure
}

/** An open question: its context, quick replies and free text, and a cross that archives it unanswered. */
export function InboxQuestionCard({
  entry,
  hostId,
  session,
  onAnswer,
  onDismiss
}: {
  entry: QuestionEntry
  /** The computer whose inbox holds the question. */
  hostId: ExecutionHostId
  /** Where the question came from, as the Inbox labels its source; shown as the card's author. */
  session: string
  onAnswer: (text: string) => Promise<unknown>
  /** Archives it unanswered. */
  onDismiss: () => Promise<unknown>
}): React.JSX.Element {
  const t = useTranslate()
  const shape = useQuestionShape(entry)
  const [draft, setDraft] = useState<string | null>(null)
  const { doing, error, run } = useOwnerAction<'answer' | 'archive'>()

  const answer = (text: string): void => {
    const words = text.trim()
    if (words && doing === null) {
      run('answer', () =>
        onAnswer(words).catch((failure: unknown) => {
          throw refusalOf(failure, t)
        })
      )
    }
  }

  return (
    <InboxCard
      role="article"
      aria-label={entry.title}
      data-inbox-question={entry.id}
      avatar={<InboxAvatar kind="question" />}
      source={session}
      tag={<BotItemNeedsYouTag />}
      at={entry.createdAt}
      title={entry.title}
      workspaceId={entry.worktreeId}
      hostId={hostId}
      action={
        <InboxCloseButton
          label={t('inbox.archiveUnanswered', 'Archive without answering')}
          disabled={doing !== null}
          onClose={() =>
            run('archive', () =>
              onDismiss().catch((failure: unknown) => {
                throw refusalOf(failure, t)
              })
            )
          }
        />
      }
    >
      {entry.body.trim() ? <InboxMarkdown text={entry.body} /> : null}
      <fieldset disabled={doing !== null} className={INBOX_CARD_REPLIES}>
        <BotItemQuestionLines
          shape={shape}
          askId={entry.id}
          waiting
          shownTitle={entry.title}
          actions={{
            send: answer,
            edit: setDraft,
            type: (words) => setDraft(words ?? ''),
            restore: () => false
          }}
        />
        {draft !== null ? (
          <InboxAnswerField value={draft} onChange={setDraft} onSend={answer} />
        ) : null}
      </fieldset>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </InboxCard>
  )
}
