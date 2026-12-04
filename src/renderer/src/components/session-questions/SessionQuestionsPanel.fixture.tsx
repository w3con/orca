import { defineFixture } from '../../component-fixtures/component-fixture'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { SessionQuestionsView } from './SessionQuestionsPanel'

const LOCAL = { kind: 'local' } as const

const open: SessionBoardEntry = {
  id: 'question-1',
  kind: 'question',
  worktreeId: 'repo::/work/app',
  paneKey: null,
  orcaSessionId: null,
  terminalHandle: null,
  title: 'Which migration strategy should I use?',
  body: 'The `orders` table has **4M rows**. A single `ALTER TABLE` locks writes for a few minutes; the batched variant takes about an hour.\n\n- Lock window matters for checkout\n- Batched needs a backfill job',
  ask: {
    questions: [
      {
        prompt: 'Which migration strategy should I use?',
        options: [
          { label: 'Batched backfill', detail: 'No lock, slower' },
          { label: 'Single ALTER during a maintenance window' },
          { label: 'Postpone until the next release' }
        ],
        recommended: 0
      }
    ]
  },
  state: 'open',
  answerText: null,
  closeNote: null,
  createdAt: 1,
  updatedAt: 1,
  closedAt: null
}

const answered: SessionBoardEntry = {
  ...open,
  id: 'question-2',
  title: 'Keep the legacy export endpoint?',
  body: '',
  ask: null,
  state: 'answered',
  answerText: 'Keep it until the mobile app drops v3.'
}

const noReplies: SessionBoardEntry = {
  ...open,
  id: 'question-3',
  title: 'What should the retry limit be for the webhook sender?',
  body: '',
  ask: null
}

const noop = (): void => {}

export const openWithOptions = defineFixture({
  width: 360,
  render: () => <SessionQuestionsView target={LOCAL} questions={[open]} onAnswered={noop} />
})

export const answeredAndFreeText = defineFixture({
  width: 360,
  render: () => (
    <SessionQuestionsView target={LOCAL} questions={[answered, noReplies]} onAnswered={noop} />
  )
})

export const freeTextOpen = defineFixture({
  width: 360,
  render: () => <SessionQuestionsView target={LOCAL} questions={[noReplies]} onAnswered={noop} />,
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-session-question] button')?.click()
  }
})

export const noQuestions = defineFixture({
  width: 360,
  render: () => <SessionQuestionsView target={LOCAL} questions={[]} onAnswered={noop} />
})

export const noSessionFocused = defineFixture({
  width: 360,
  render: () => <SessionQuestionsView target={null} questions={[]} onAnswered={noop} />
})
