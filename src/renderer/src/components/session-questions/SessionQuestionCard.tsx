import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { botItemQuestionShape } from '../../../../shared/bots/bot-item-ask'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { BotItemActivityCard } from '../bots/items/BotItemActivityCard'
import { BotItemMarkdown } from '../bots/items/BotItemMarkdown'
import { BotItemNeedsYouTag } from '../bots/items/BotItemNeedsYouTag'
import { BotItemQuestionLines } from '../bots/items/BotItemQuestionLines'
import { SessionBoardAvatar } from './SessionBoardAvatar'
import { SessionBoardCloseButton } from './SessionBoardCloseButton'
import { answerQuestion, dismissQuestion, useOwnerAction } from './session-board-owner-calls'

function useQuestionShape(entry: SessionBoardEntry) {
  return useMemo(() => {
    const asked = botItemQuestionShape({
      ask: entry.ask ?? { questions: [{ prompt: entry.title, options: [] }] }
    })
    return { body: entry.body, decisions: asked.decisions.slice(0, 1) }
  }, [entry.ask, entry.body, entry.title])
}

/** An open question: its context, quick replies and free text, and a cross that archives it unanswered. */
export function SessionQuestionCard({
  entry,
  target,
  session,
  onSettled
}: {
  entry: SessionBoardEntry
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
    <BotItemActivityCard
      role="article"
      aria-label={entry.title}
      data-session-question={entry.id}
      avatar={<SessionBoardAvatar kind="question" />}
      name={session}
      tag={<BotItemNeedsYouTag />}
      at={entry.createdAt}
      action={
        <SessionBoardCloseButton
          label={t('sessionQuestions.archiveUnanswered', 'Archive without answering')}
          disabled={doing !== null}
          onClose={() => run('archive', () => dismissQuestion(target, entry.id))}
        />
      }
    >
      {entry.body.trim() ? (
        <BotItemMarkdown
          text={entry.body}
          // The context reads muted over the bold question, as in an item's Activity.
          className="text-muted-foreground [&_*]:text-muted-foreground [&_ol]:pl-4 [&_ul]:pl-4"
        />
      ) : null}
      <fieldset disabled={doing !== null} className="min-w-0">
        <BotItemQuestionLines
          shape={shape}
          askId={entry.id}
          waiting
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
              size="sm"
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
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </BotItemActivityCard>
  )
}
