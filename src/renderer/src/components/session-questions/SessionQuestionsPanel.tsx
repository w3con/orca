import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { SessionQuestionCard } from './SessionQuestionCard'
import { useFocusedSessionQuestions } from './use-focused-session-questions'

export function SessionQuestionsView({
  target,
  questions,
  onAnswered
}: {
  /** Null when no agent session is focused. */
  target: RuntimeClientTarget | null
  questions: readonly SessionBoardEntry[]
  onAnswered: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (!target || questions.length === 0) {
    return (
      <p className="px-4 py-6 text-center text-xs text-muted-foreground">
        {target
          ? t('sessionQuestions.empty', 'This session has no questions for you.')
          : t('sessionQuestions.noSession', 'Focus an agent session to see its questions.')}
      </p>
    )
  }
  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      {questions.map((entry) => (
        <SessionQuestionCard key={entry.id} entry={entry} target={target} onAnswered={onAnswered} />
      ))}
    </div>
  )
}

/** The right sidebar's Questions panel: what the focused agent session asks its owner. */
export default function SessionQuestionsPanel(): React.JSX.Element {
  const { target, questions, replace } = useFocusedSessionQuestions()
  return <SessionQuestionsView target={target} questions={questions} onAnswered={replace} />
}
