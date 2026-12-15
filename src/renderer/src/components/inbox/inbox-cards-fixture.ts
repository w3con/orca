// Synthetic Inbox questions, notes and a bot's Needs you item across several days, for the card layout fixture.
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import { makeTestBotItem } from '../../../../shared/bots/bot-item.test-fixture'
import type { BotFeedItem, InboxEntryFeedItem } from './all-owner-feed-items'
import type {
  NoteEntry,
  OwnerInboxEntry,
  QuestionEntry
} from '../../../../shared/owner-inbox/owner-inbox-entry'

const HOUR = 3_600_000
const DAY = 24 * HOUR
// Today at 11:40, then whole days back, so each day keeps its heading whatever the hour of the shot.
const today = new Date()
const NOON = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 11, 40).getTime()
const at = (daysBack: number, hours = 0): number => NOON - daysBack * DAY + hours * HOUR

const noteEntry = (fields: Partial<NoteEntry> & Pick<NoteEntry, 'id' | 'title'>): NoteEntry => ({
  kind: 'note',
  state: 'open',
  worktreeId: null,
  paneKey: null,
  orcaSessionId: null,
  body: '',
  createdAt: at(0),
  updatedAt: at(0),
  closedAt: null,
  closedBy: null,
  revision: 1,
  ...fields
})

const questionEntry = (
  fields: Partial<QuestionEntry> & Pick<QuestionEntry, 'id' | 'title'>
): QuestionEntry => ({
  kind: 'question',
  state: 'open',
  worktreeId: null,
  paneKey: null,
  orcaSessionId: null,
  body: '',
  createdAt: at(0),
  updatedAt: at(0),
  closedAt: null,
  closedBy: null,
  revision: 1,
  ask: null,
  answerText: null,
  closeNote: null,
  ...fields
})

export const withOptions = questionEntry({
  id: 'question-options',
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

export const freeText = questionEntry({
  id: 'question-free-text',
  title: 'What should the retry limit be for the webhook sender?',
  body: 'It retries forever today, and the queue fills up when a customer endpoint is down.',
  agent: 'codex',
  model: 'gpt-5',
  createdAt: at(1, 3)
})

export const longTitle = questionEntry({
  id: 'question-long-title',
  title:
    'The staging certificate expires on Friday and the renewal job failed twice with the same DNS error; should I switch the challenge type?',
  body: 'The log is at /Users/sam/work/infra/logs/renew-2026.12.log; the job retries at 06:00.',
  createdAt: at(3, 1)
})

export const plainLines = noteEntry({
  id: 'note-lines',
  title: 'Nightly backup',
  body: 'Backup finished in 14 minutes\nThree databases copied, one skipped\nThe skipped one is locked by a migration',
  agent: 'codex',
  createdAt: at(0, -2)
})

export const decision = noteEntry({
  id: 'note-decision',
  title: 'Kept the old cache key for a week',
  body:
    'The image build passed on all three platforms after the cache fix. I left the old cache key in place for a week, e.g. for branches that have not rebased yet. ' +
    'Nothing needs your answer.',
  createdAt: at(1, 3)
})

const OLD = new Date(today.getFullYear() - 1, 10, 28, 9, 15).getTime()

export const archived: OwnerInboxEntry[] = [
  { ...plainLines, state: 'read', closedAt: at(0, -1), updatedAt: at(0, -1), closedBy: 'owner' },
  {
    ...withOptions,
    state: 'answered',
    answerText: 'eu-west',
    closedAt: at(1),
    updatedAt: at(1),
    closedBy: 'owner'
  },
  questionEntry({
    id: 'question-archived',
    state: 'answered',
    title: 'Merge the release branch now?',
    answerText: 'Wait for the smoke tests.',
    agent: 'claude',
    model: 'claude-sonnet-4-5',
    createdAt: at(9),
    updatedAt: at(9),
    closedAt: at(9),
    closedBy: 'owner'
  }),
  { ...longTitle, state: 'removed', closedAt: at(4), updatedAt: at(4), closedBy: 'agent' },
  noteEntry({
    id: 'note-archived',
    state: 'read',
    title: 'Dependencies updated',
    body: 'Bumped `vite` and `vitest`; no code changes were needed.',
    createdAt: OLD,
    updatedAt: OLD,
    closedAt: OLD,
    closedBy: 'owner'
  })
]

const SESSIONS: Record<string, string> = {
  [withOptions.id]: 'App',
  [freeText.id]: 'API',
  [longTitle.id]: 'Infra',
  [plainLines.id]: 'Docs',
  [decision.id]: 'App',
  'note-archived': 'Docs'
}

/** An entry as the Inbox lists it, named by the project it came from. */
export const feedItem = (entry: OwnerInboxEntry, sortAt = entry.createdAt): InboxEntryFeedItem => ({
  kind: 'entry',
  key: entry.id,
  entry,
  source: { key: `session:${entry.id}`, label: SESSIONS[entry.id] ?? 'App' },
  label: SESSIONS[entry.id] ?? 'App',
  sortAt
})

const REFERENCE_BODY = `The weekly report is ready, but two of its numbers disagree with last week’s, so I held it back.

**Why I can’t decide myself**

- The revenue line moved by 4% after the source switched to the new export.
- Last week’s report used the old export, which double-counted refunds.

**Options**

- **Send now.** The numbers are right; a footnote explains the jump.
- **Restate last week.** Both reports agree, a day later.

Either way, the draft stays at ~/reports/weekly/2026-w50.md until you answer.`

const reportItem = makeTestBotItem(90, {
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

/** A bot's question that needs the owner, with the chat that raised it. */
export const botFeedItem: BotFeedItem = {
  kind: 'bot',
  key: 'bot-report',
  source: { key: 'bot:cos', label: fixtureCos.name },
  label: fixtureCos.name,
  bot: fixtureCos,
  item: reportItem,
  chat: { name: null, startedAt: at(0, -1), agent: 'claude', model: 'claude-opus-5-5' },
  sortAt: reportItem.lastActivityAt
}
