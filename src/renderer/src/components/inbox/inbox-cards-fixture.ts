// Synthetic Inbox cards across several days, every card kind, for the card layout fixture.
import { makeTestBotItem } from '../../../../shared/bots/bot-item.test-fixture'
import type {
  NoteEntry,
  QuestionEntry,
  OwnerInboxEntry
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import { archivedAt } from './InboxArchiveCard'

const HOUR = 3_600_000
const DAY = 24 * HOUR
// Workspaces the shared Inbox fixture lookup names.
const APP = 'wt-a:/work/app'
const DOCS = folderWorkspaceKey('fw-docs')
// Today at 11:40, then whole days back, so each day keeps its heading whatever the hour of the shot.
const today = new Date()
const NOON = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 11, 40).getTime()
const at = (daysBack: number, hours = 0): number => NOON - daysBack * DAY + hours * HOUR

const shared = {
  worktreeId: DOCS,
  paneKey: null,
  orcaSessionId: null,
  title: '',
  body: '',
  createdAt: at(0),
  updatedAt: at(0),
  closedAt: null,
  closedBy: null,
  revision: 1
}

const entry = (fields: Partial<NoteEntry> & Pick<NoteEntry, 'id'>): NoteEntry => ({
  ...shared,
  kind: 'note',
  state: 'open',
  ...fields
})

const questionEntry = (
  fields: Partial<QuestionEntry> & Pick<QuestionEntry, 'id'>
): QuestionEntry => ({
  ...shared,
  kind: 'question',
  state: 'open',
  ask: null,
  answerText: null,
  closeNote: null,
  ...fields
})

const REFERENCE_BODY = `The weekly report is ready, but two of its numbers disagree with last week’s, so I held it back.

**Why I can’t decide myself**

- The revenue line moved by 4% after the source switched to the new export.
- Last week’s report used the old export, which double-counted refunds.

**Options**

- **Send now.** The numbers are right; a footnote explains the jump.
- **Restate last week.** Both reports agree, a day later.

Either way, the draft stays at ~/reports/weekly/2026-w50.md until you answer.`

export const botReference = makeTestBotItem(90, {
  status: 'needs_you',
  title: 'Send the weekly report with the new revenue numbers?',
  lastActivityAt: at(0, -1),
  chat: { id: 'chat-cos', kind: 'home', title: 'Home Chat' },
  question: {
    eventId: 'ev-90',
    text: REFERENCE_BODY,
    decisions: [
      {
        question: 'Send the weekly report with the new revenue numbers?',
        replies: [
          { label: 'Send now', recommended: true },
          { label: 'Restate last week', recommended: false }
        ]
      }
    ]
  }
})

export const cosBot = fixtureCos

/** The chat that raised the reference bot item, as its host names it. */
export const cosChat = { agent: 'claude', model: 'claude-opus-5-5' }

export const plainLines = entry({
  id: 'note-lines',
  title: 'Nightly backup',
  body: 'Backup finished in 14 minutes\nThree databases copied, one skipped\nThe skipped one is locked by a migration',
  agent: 'codex',
  createdAt: at(0, -2)
})

export const plainParagraph = entry({
  id: 'note-paragraph',
  title: 'Image build',
  body:
    'The image build passed on all three platforms after the cache fix. The Windows runner still takes twice as long as the others, mostly in the dependency step. ' +
    'I left the old cache key in place for a week, e.g. for branches that have not rebased yet. Nothing needs your answer.',
  createdAt: at(1, 3)
})

export const longTitle = entry({
  id: 'note-long-title',
  title:
    'The staging certificate expires on Friday and the renewal job failed twice with the same DNS error',
  body: 'The log is at /Users/sam/work/infra/logs/renew-2026.12.log; the job retries at 06:00.',
  createdAt: at(3, 1)
})

export const question = questionEntry({
  id: 'question-days',
  kind: 'question',
  worktreeId: APP,
  title: 'Which region should the new database go to?',
  body: '**Latency** matters more than cost here.\n\n- `eu-west` is closest to most users\n- `us-east` is cheaper by a third',
  ask: {
    questions: [
      {
        prompt: 'Which region should the new database go to?',
        options: [{ label: 'eu-west' }, { label: 'us-east' }],
        recommended: 0
      }
    ]
  },
  agent: 'claude',
  model: 'claude-opus-5-5',
  createdAt: at(0, -3)
})

const OLD = new Date(today.getFullYear() - 1, 10, 28, 9, 15).getTime()

export const archived: OwnerInboxEntry[] = [
  questionEntry({
    id: 'question-archived',
    kind: 'question',
    worktreeId: APP,
    state: 'answered',
    title: 'Merge the release branch now?',
    answerText: 'Wait for the smoke tests.',
    agent: 'claude',
    model: 'claude-sonnet-4-5',
    createdAt: at(9),
    updatedAt: at(9),
    closedAt: at(9)
  }),
  entry({
    id: 'note-archived',
    state: 'read',
    title: 'Dependencies updated',
    body: 'Bumped `vite` and `vitest`; no code changes were needed.',
    createdAt: OLD,
    updatedAt: OLD,
    closedAt: OLD
  })
]

const closedPage: OwnerInboxEntry[] = [
  { ...plainLines, state: 'read', closedAt: at(0, -1), updatedAt: at(0, -1) },
  { ...question, state: 'answered', answerText: 'eu-west', closedAt: at(1), updatedAt: at(1) },
  {
    ...longTitle,
    state: 'removed',
    closedAt: at(4),
    updatedAt: at(4)
  },
  ...archived
]

export const archivePage = closedPage.sort((a, b) => archivedAt(b) - archivedAt(a))
