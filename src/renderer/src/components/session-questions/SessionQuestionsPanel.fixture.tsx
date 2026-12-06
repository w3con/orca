import { defineFixture } from '../../component-fixtures/component-fixture'
import {
  QUESTION_DISMISSED_NOTE,
  type SessionBoardEntry,
  type SessionBoardOwnerList
} from '../../../../shared/session-board/session-board-entry'
import { SessionBoardView } from './SessionQuestionsPanel'

const LOCAL = { kind: 'local' } as const
const AT = new Date(2026, 10, 20, 15, 56).getTime()
const minutes = (n: number): number => AT + n * 60_000

const base: SessionBoardEntry = {
  id: 'question-1',
  kind: 'question',
  worktreeId: 'repo::/work/app',
  paneKey: null,
  orcaSessionId: null,
  title: 'Which migration strategy should I use?',
  body: '',
  ask: null,
  state: 'open',
  answerText: null,
  closeNote: null,
  createdAt: minutes(0),
  updatedAt: minutes(0),
  closedAt: null
}

const options: SessionBoardEntry = {
  ...base,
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
  }
}

const noReplies: SessionBoardEntry = {
  ...base,
  id: 'question-2',
  title: 'What should the retry limit be for the webhook sender?'
}

const note: SessionBoardEntry = {
  ...base,
  id: 'note-1',
  kind: 'note',
  title: 'The branch is green again',
  body: 'The flaky `checkout` spec was a clock race. Fixed in `a1b2c3d`; CI passes on **all three** platforms.',
  createdAt: minutes(-12),
  updatedAt: minutes(-12)
}

const closed = (entry: Partial<SessionBoardEntry>, at: number): SessionBoardEntry => ({
  ...base,
  ...entry,
  createdAt: at - 30,
  updatedAt: minutes(at),
  closedAt: minutes(at)
})

const archive: SessionBoardEntry[] = [
  closed(
    {
      id: 'question-a1',
      state: 'answered',
      title: 'Merge the release branch now?',
      answerText: 'Wait until the smoke tests finish.'
    },
    -20
  ),
  closed(
    {
      id: 'question-a2',
      state: 'removed',
      title: 'Is the staging database safe to reset?',
      closeNote: 'The task changed; nothing to reset any more.'
    },
    -40
  ),
  closed({ id: 'question-a3', state: 'removed', title: 'Rename the `orders` table?' }, -55),
  closed(
    {
      id: 'question-a4',
      state: 'removed',
      title: 'Which logging level should the worker use?',
      closeNote: QUESTION_DISMISSED_NOTE
    },
    -70
  ),
  closed(
    {
      id: 'note-a5',
      kind: 'note',
      state: 'read',
      title: 'Dependencies updated',
      body: 'Bumped `vite` and `vitest`; no code changes were needed.'
    },
    -90
  ),
  closed(
    {
      id: 'note-a6',
      kind: 'note',
      state: 'removed',
      title: 'The deploy is blocked on a certificate',
      body: 'Waiting on the new certificate before the deploy can go.'
    },
    -110
  )
]

const otherOpen: SessionBoardEntry[] = [
  {
    ...base,
    id: 'question-o1',
    paneKey: 'tab_other:11111111-1111-4111-8111-111111111111',
    title: 'Can I delete the unused `legacy-export` folder?',
    createdAt: minutes(-30)
  },
  {
    ...note,
    id: 'note-o2',
    orcaSessionId: 'session-gone',
    title: 'Finished the docs pass',
    body: 'Every page links to the new guide.',
    createdAt: minutes(-8)
  }
]

const list = (feed: SessionBoardEntry[], closedEntries: SessionBoardEntry[] = []) =>
  ({
    feed,
    archive: closedEntries,
    archiveLimit: 50,
    archiveTruncated: false
  }) satisfies SessionBoardOwnerList

const NAMES: Record<string, string> = {
  'tab_other:11111111-1111-4111-8111-111111111111': 'Docs agent'
}
const nameOf = (entry: SessionBoardEntry): string | null =>
  (entry.paneKey ? NAMES[entry.paneKey] : null) ?? null

const noop = (): void => {}

function view(
  focused: SessionBoardOwnerList | null,
  others: SessionBoardEntry[] = []
): React.JSX.Element {
  return (
    <div className="bg-sidebar">
      <SessionBoardView
        target={LOCAL}
        focused={focused}
        focusedName="Release agent"
        others={others}
        nameOf={nameOf}
        onSettled={noop}
      />
    </div>
  )
}

export const feedWithNoteAndQuestion = defineFixture({
  width: 360,
  render: () => view(list([note, options]))
})

export const freeTextOpen = defineFixture({
  width: 360,
  render: () => view(list([noReplies])),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-session-question] button')?.click()
  }
})

export const archiveExpanded = defineFixture({
  width: 360,
  render: () => view(list([note], archive.slice(0, 4))),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
  }
})

export const archiveNotesTruncated = defineFixture({
  width: 360,
  render: () => view({ ...list([], archive.slice(4)), archiveTruncated: true }),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
  }
})

export const otherSessions = defineFixture({
  width: 360,
  render: () => view(list([options]), otherOpen)
})

export const nothingWaiting = defineFixture({
  width: 360,
  render: () => view(list([]))
})

export const noSessionFocusedWorkspaceList = defineFixture({
  width: 360,
  render: () => view(null, otherOpen)
})

export const noSessionFocused = defineFixture({
  width: 360,
  render: () => view(null)
})
