// Synthetic Inbox entries and places for the Inbox fixtures.
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import { makeTestBotItem } from '../../../../shared/bots/bot-item.test-fixture'
import type {
  NoteEntry,
  QuestionEntry,
  OwnerInboxChat,
  OwnerInboxEntry
} from '../../../../shared/owner-inbox/owner-inbox-entry'
import type { InboxSourceLevel } from '../../../../shared/owner-inbox/inbox-source-filter'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import {
  inboxEntrySessionId,
  type InboxPlace,
  type InboxSourceLookup
} from './all-owner-feed-items'
import { inboxStartLabel } from './inbox-source-label'

// "Platform" groups the App repo (main and one linked worktree) and the API repo; Docs is an ungrouped folder.
const WS_A = 'wt-a:/work/app'
const WS_A_LOGIN = 'wt-a-login:/work/app-login'
const WS_B = 'wt-b:/work/api'
const WS_DOCS = folderWorkspaceKey('fw-docs')
const WS_COS = folderWorkspaceKey(fixtureCos.folderWorkspaceId)
const AT = new Date(2026, 10, 20, 15, 56).getTime()
const minutes = (n: number): number => AT + n * 60_000

const unclosed = { closedAt: null, closedBy: null, revision: 1 } as const

const base: QuestionEntry = {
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
  ...unclosed
}

export const options: QuestionEntry = {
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

export const noReplies: QuestionEntry = {
  ...base,
  id: 'question-2',
  title: 'What should the retry limit be for the webhook sender?'
}

const note: NoteEntry = {
  id: 'note-1',
  kind: 'note',
  worktreeId: WS_A,
  paneKey: null,
  orcaSessionId: null,
  state: 'open',
  ...unclosed,
  title: 'The branch is green again',
  body: 'The flaky `checkout` spec was a clock race. Fixed in `a1b2c3d`; CI passes on **all three** platforms.',
  createdAt: minutes(-12),
  updatedAt: minutes(-12)
}

const closed = (
  entry: Partial<QuestionEntry> | (Partial<NoteEntry> & Pick<NoteEntry, 'kind'>),
  at: number
): OwnerInboxEntry => {
  const times = { createdAt: at - 30, updatedAt: minutes(at), closedAt: minutes(at) }
  return entry.kind === 'note' ? { ...note, ...entry, ...times } : { ...base, ...entry, ...times }
}

export const archiveEntries: OwnerInboxEntry[] = [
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
      closedBy: 'owner'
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

const platform = { key: 'group:platform', label: 'Platform' }
export const app = { key: 'repo:app', label: 'Platform / App' }
const api = { key: 'repo:api', label: 'Platform / API' }
export const docs = { key: 'folder:fw-docs', label: 'Docs' }
const PLACES: Record<string, InboxPlace> = {
  [WS_A]: {
    group: platform,
    project: app,
    workspace: { key: `workspace:${WS_A}`, label: app.label }
  },
  [WS_A_LOGIN]: {
    group: platform,
    project: app,
    workspace: { key: `workspace:${WS_A_LOGIN}`, label: 'Platform / App · login-flow' }
  },
  [WS_B]: {
    group: platform,
    project: api,
    workspace: { key: `workspace:${WS_B}`, label: api.label }
  },
  [WS_DOCS]: {
    group: docs,
    project: docs,
    workspace: { key: `workspace:${WS_DOCS}`, label: docs.label }
  }
}
// Enough projects to overflow the chip row; one shares the bot's name, which its chip must not repeat.
// Long enough to truncate in a menu row's delete confirm.
export const LONG_PROJECT = 'Customer onboarding experiments'
const MORE_PROJECTS = [
  'Mobile',
  'Billing',
  'Infra',
  'Design system',
  'Analytics',
  fixtureCos.name,
  LONG_PROJECT
]
const moreWorkspace = (index: number): string => `wt-more-${index}:/work/more-${index}`
MORE_PROJECTS.forEach((label, index) => {
  const project = { key: `repo:more-${index}`, label }
  PLACES[moreWorkspace(index)] = {
    group: project,
    project,
    workspace: { key: `workspace:${moreWorkspace(index)}`, label }
  }
})
export const moreEntries = (kind: 'open' | 'archived'): OwnerInboxEntry[] =>
  MORE_PROJECTS.map((label, index) =>
    kind === 'open'
      ? {
          ...note,
          id: `note-more-${index}`,
          worktreeId: moreWorkspace(index),
          title: `${label}: the nightly build passed`,
          body: '',
          createdAt: minutes(-60 - index * 7)
        }
      : closed(
          {
            id: `note-more-archived-${index}`,
            worktreeId: moreWorkspace(index),
            kind: 'note',
            state: 'read',
            title: `${label}: dependencies updated`,
            body: ''
          },
          -130 - index * 9
        )
  )
archiveEntries.push(...moreEntries('archived'))

const SESSION_NAMES: Record<string, string> = {
  'pane-retries': 'Webhook retries',
  'session-checkout': 'Fix flaky checkout spec',
  // Two sessions of one name: at the Agent level their chips carry their workspaces.
  'session-schema': 'Webhook retries'
}
// The CoS home chat after a /clear: its inbox question names the new session, its items the chat.
const CHAT_ROOTS: Record<string, string> = { 'chat-cos-2': 'chat-cos' }
// The CoS bot's other chats, as the host names them: one by its name, two unnamed by their start.
const CHATS: Record<string, OwnerInboxChat> = {
  'chat-cos-review': { name: 'Review the API docs', startedAt: minutes(-300) },
  'chat-cos-import': { name: null, startedAt: minutes(-1500) },
  'chat-cos-notes': { name: null, startedAt: minutes(-95) }
}
// A project hidden while it held something, since removed from Orca.
export const GONE = { key: 'repo:gone', label: 'Old prototype' }

export const lookupAt = (level: InboxSourceLevel): InboxSourceLookup => ({
  level,
  place: (id) => PLACES[id] ?? null,
  homeBot: (id) => (id === WS_COS ? fixtureCos : null),
  sessionName: (entry) => SESSION_NAMES[inboxEntrySessionId(entry) ?? ''] ?? null,
  chatRoot: (sessionId) => CHAT_ROOTS[sessionId] ?? sessionId,
  chat: (chatRoot) => CHATS[chatRoot] ?? null,
  startLabel: inboxStartLabel,
  noWorkspaceLabel: 'No workspace'
})

export const botItem = makeTestBotItem(77, {
  status: 'needs_you',
  title: 'Fix the flaky CI tests',
  lastActivityAt: minutes(-5),
  chat: { id: 'chat-cos', kind: 'home', title: 'Home Chat' },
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
})

// One of each kind of place, and the bot both through its items and through a session in its home.
export const feedEntries: OwnerInboxEntry[] = [
  { ...noReplies, paneKey: 'pane-retries' },
  { ...note, worktreeId: WS_A_LOGIN, orcaSessionId: 'session-checkout' },
  {
    ...base,
    id: 'question-api',
    worktreeId: WS_B,
    orcaSessionId: 'session-schema',
    title: 'Can the `v1` endpoints go?',
    createdAt: minutes(-30)
  },
  {
    ...note,
    id: 'note-docs',
    worktreeId: WS_DOCS,
    title: 'The changelog draft is ready',
    body: 'Three sections, one per release train.',
    createdAt: minutes(-45)
  },
  {
    ...base,
    id: 'question-cos',
    worktreeId: WS_COS,
    orcaSessionId: 'chat-cos-2',
    title: 'Send the weekly summary today or tomorrow?',
    createdAt: minutes(-8)
  }
]

const cosChatEntry = (
  from: OwnerInboxEntry,
  id: string,
  orcaSessionId: string,
  title: string,
  at: number
): OwnerInboxEntry => ({
  ...from,
  id,
  worktreeId: WS_COS,
  orcaSessionId,
  title,
  body: '',
  createdAt: minutes(at)
})

// Several chats of one bot, each its own source at the Agent level.
export const botChatEntries: OwnerInboxEntry[] = [
  cosChatEntry(base, 'question-cos-review', 'chat-cos-review', 'Link the new docs?', -15),
  cosChatEntry(note, 'note-cos-import', 'chat-cos-import', 'The import finished overnight', -25),
  cosChatEntry(note, 'note-cos-notes', 'chat-cos-notes', 'Release notes drafted', -35)
]

export const botChatItem = makeTestBotItem(78, {
  status: 'needs_you',
  title: 'Quarterly plan: hiring line',
  lastActivityAt: minutes(-3),
  chat: { id: 'chat-cos-plan', kind: 'chat', title: 'Quarterly plan' },
  question: { eventId: 'ev-78', text: 'Keep the hiring line in the plan?', decisions: [] }
})
