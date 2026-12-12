import { defineFixture } from '../../component-fixtures/component-fixture'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import { makeTestBotItem } from '../../../../shared/bots/bot-item.test-fixture'
import {
  QUESTION_DISMISSED_NOTE,
  type SessionBoardEntry
} from '../../../../shared/session-board/session-board-entry'
import { InboxFeedView } from './SessionQuestionsPanel'
import { buildBoardFeedItems, type FeedItem } from './all-owner-feed-items'

const WS_A = 'wt-a:/work/app'
const WS_B = 'wt-b:/work/api'
const AT = new Date(2026, 10, 20, 15, 56).getTime()
const minutes = (n: number): number => AT + n * 60_000

const base: SessionBoardEntry = {
  id: 'question-1',
  kind: 'question',
  worktreeId: WS_A,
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

const archiveEntries: SessionBoardEntry[] = [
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
      worktreeId: WS_B,
      state: 'removed',
      title: 'Is the staging database safe to reset?',
      closeNote: 'The task changed; nothing to reset any more.'
    },
    -40
  ),
  closed(
    {
      id: 'question-a3',
      state: 'removed',
      title: 'Which logging level should the worker use?',
      closeNote: QUESTION_DISMISSED_NOTE
    },
    -70
  ),
  closed(
    {
      id: 'note-a4',
      worktreeId: WS_B,
      kind: 'note',
      state: 'read',
      title: 'Dependencies updated',
      body: 'Bumped `vite` and `vitest`; no code changes were needed.'
    },
    -90
  ),
  closed(
    {
      id: 'note-a5',
      kind: 'note',
      state: 'removed',
      title: 'The deploy is blocked on a certificate',
      body: 'Waiting on the new certificate before the deploy can go.'
    },
    -110
  )
]

const LABELS: Record<string, string> = { [WS_A]: 'App', [WS_B]: 'Platform / API' }
const boardItems = (entries: SessionBoardEntry[]) =>
  buildBoardFeedItems(entries, (id) => LABELS[id] ?? null, 'No workspace')
const archive = boardItems(archiveEntries)

const srcBot = { kind: 'bot' as const, botId: fixtureCos.id, label: fixtureCos.name }

const botItem: FeedItem = {
  kind: 'bot',
  key: `bot:${fixtureCos.hostId}:${fixtureCos.id}:uid-77`,
  source: srcBot,
  bot: fixtureCos,
  item: makeTestBotItem(77, {
    status: 'needs_you',
    lastActivityAt: minutes(-5),
    question: {
      eventId: 'ev-77',
      text: 'The tests are flaky on CI. Should I open a PR with the fix now?',
      decisions: [
        {
          question: 'Open a PR?',
          replies: [
            { label: 'Yes', recommended: true },
            { label: 'No', recommended: false }
          ]
        }
      ]
    }
  }),
  sortAt: minutes(-5)
}

const feedItems: FeedItem[] = [
  ...boardItems([noReplies, { ...note, worktreeId: WS_B }]),
  botItem
].sort((a, b) => b.sortAt - a.sortAt)

const noop = (): void => {}

const openArchive = (frame: HTMLElement): void => {
  frame.querySelector<HTMLButtonElement>('section > button[aria-expanded]')?.click()
}

function view(
  items: readonly FeedItem[],
  { truncated = false }: { truncated?: boolean } = {}
): React.JSX.Element {
  return (
    <div className="bg-sidebar">
      <InboxFeedView
        items={items}
        archive={archive}
        archiveTruncated={truncated}
        onSettleBoard={noop}
      />
    </div>
  )
}

export const inbox = defineFixture({
  width: 360,
  render: () => view(feedItems)
})

export const questionWithOptions = defineFixture({
  width: 360,
  render: () => view(boardItems([options]))
})

export const archiveOpen = defineFixture({
  width: 360,
  render: () => view(boardItems([noReplies]), { truncated: true }),
  interact: openArchive
})

export const freeTextOpen = defineFixture({
  width: 360,
  render: () => view(boardItems([noReplies])),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-session-question] button')?.click()
  }
})

export const nothingWaiting = defineFixture({
  width: 360,
  render: () => view([])
})
