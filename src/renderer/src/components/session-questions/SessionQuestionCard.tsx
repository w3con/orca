import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { botItemQuestionShape } from '../../../../shared/bots/bot-item-ask'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { BotItemMarkdown } from '../bots/items/BotItemMarkdown'
import { BotItemQuestionLines } from '../bots/items/BotItemQuestionLines'

function useQuestionShape(entry: SessionBoardEntry) {
  return useMemo(() => {
    const asked = botItemQuestionShape({
      ask: entry.ask ?? { questions: [{ prompt: entry.title, options: [] }] }
    })
    return { body: entry.body, decisions: asked.decisions.slice(0, 1) }
  }, [entry.ask, entry.body, entry.title])
}

export function SessionQuestionCard({
  entry,
  target,
  onAnswered
}: {
  entry: SessionBoardEntry
  target: RuntimeClientTarget
  onAnswered: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  const shape = useQuestionShape(entry)
  const [draft, setDraft] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const answered = entry.state === 'answered'

  const answer = (text: string): void => {
    const words = text.trim()
    if (!words || sending) {
      return
    }
    setSending(true)
    setError(null)
    callRuntimeRpc<{ question: SessionBoardEntry }>(target, 'questions.owner.answer', {
      id: entry.id,
      text: words
    })
      .then((result) => onAnswered(result.question))
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure))
      )
      .finally(() => setSending(false))
  }

  return (
    <article
      data-session-question={entry.id}
      className="rounded-lg border border-border bg-card px-3 py-2.5"
    >
      {entry.body.trim() ? <BotItemMarkdown text={entry.body} /> : null}
      <fieldset disabled={sending || answered} className="min-w-0">
        <BotItemQuestionLines
          shape={shape}
          askId={entry.id}
          waiting={!answered}
          actions={{
            send: answer,
            edit: setDraft,
            type: (words) => setDraft(words ?? ''),
            restore: () => false,
            sent: new Map([[entry.id, [entry.answerText]]])
          }}
        />
        {draft !== null && !answered ? (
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
      {answered ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {t('sessionQuestions.answered', 'Answered — waiting for the agent')}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </article>
  )
}
