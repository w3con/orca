import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { botItemQuestionShape } from '../../../../shared/bots/bot-item-ask'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  QuestionEntry,
  SessionBoardEntry
} from '../../../../shared/session-board/session-board-entry'
import { BotItemNeedsYouTag } from '../bots/items/BotItemNeedsYouTag'
import { BotItemQuestionLines } from '../bots/items/BotItemQuestionLines'
import { INBOX_CARD_REPLIES, InboxCard, InboxMarkdown } from './InboxCard'
import { SessionBoardAvatar } from './SessionBoardAvatar'
import { boardTargetHostId } from './session-board-hosts'
import { SessionBoardCloseButton } from './SessionBoardCloseButton'
import { answerQuestion, dismissQuestion, useOwnerAction } from './session-board-owner-calls'

function useQuestionShape(entry: QuestionEntry) {
  return useMemo(() => {
    const asked = botItemQuestionShape({
      ask: entry.ask ?? { questions: [{ prompt: entry.title, options: [] }] }
    })
    // The card draws the body itself, above the replies.
    return { body: '', decisions: asked.decisions.slice(0, 1) }
  }, [entry.ask, entry.title])
}

/** An open question: its context, quick replies and free text, and a cross that archives it unanswered. */
export function SessionQuestionCard({
  entry,
  target,
  session,
  onSettled
}: {
  entry: QuestionEntry
  target: RuntimeClientTarget
  /** Where the question came from, as the Inbox labels its source; shown as the card's author. */
  session: string
  onSettled: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  const shape = useQuestionShape(entry)
  const [draft, setDraft] = useState<string | null>(null)
  const { doing, error, run } = useOwnerAction<'answer' | 'archive'>(onSettled)

  const answer = (text: string): void => {
    const words = text.trim()
    if (words && doing === null) {
      run('answer', () => answerQuestion(target, entry.id, words))
    }
  }

  return (
    <InboxCard
      role="article"
      aria-label={entry.title}
      data-session-question={entry.id}
      avatar={<SessionBoardAvatar kind="question" />}
      source={session}
      tag={<BotItemNeedsYouTag />}
      at={entry.createdAt}
      title={entry.title}
      workspaceId={entry.worktreeId}
      hostId={boardTargetHostId(target)}
      action={
        <SessionBoardCloseButton
          label={t('sessionQuestions.archiveUnanswered', 'Archive without answering')}
          disabled={doing !== null}
          onClose={() => run('archive', () => dismissQuestion(target, entry.id))}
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
          <div className="mt-2 flex flex-col gap-2">
            <Textarea
              autoFocus
              value={draft}
              aria-label={t('sessionQuestions.answerLabel', 'Your answer')}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !isImeOwnedKeyboardEvent(event)) {
                  event.preventDefault()
                  answer(draft)
                }
              }}
            />
            <Button
              size="xs"
              className="self-end"
              disabled={!draft.trim()}
              onClick={() => answer(draft)}
            >
              {t('sessionQuestions.send', 'Send')}
            </Button>
          </div>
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
