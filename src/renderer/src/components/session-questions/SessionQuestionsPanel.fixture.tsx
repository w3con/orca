import { defineFixture } from '../../component-fixtures/component-fixture'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import { makeTestBotItem } from '../../../../shared/bots/bot-item.test-fixture'
import {
  QUESTION_DISMISSED_NOTE,
  type SessionBoardEntry
} from '../../../../shared/session-board/session-board-entry'
import { useState } from 'react'
import {
  DEFAULT_INBOX_SOURCE_FILTER,
  hiddenInboxSources,
  withInboxSourceShown,
  type InboxSourceFilter,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { InboxFeedView } from './SessionQuestionsPanel'
import { InboxArchiveView } from './SessionBoardArchive'
import {
  buildAllFeedItems,
  buildBoardFeedItems,
  inboxFeedContent,
  type InboxPlace,
  type InboxSourceLookup
} from './all-owner-feed-items'

// "Platform" groups the App repo (main and one linked worktree) and the API repo; Docs is an ungrouped folder.
const WS_A = 'wt-a:/work/app'
const WS_A_LOGIN = 'wt-a-login:/work/app-login'
const WS_B = 'wt-b:/work/api'
const WS_DOCS = folderWorkspaceKey('fw-docs')
const WS_COS = folderWorkspaceKey(fixtureCos.folderWorkspaceId)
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

const platform = { key: 'group:platform', label: 'Platform' }
const app = { key: 'repo:app', label: 'Platform / App' }
const api = { key: 'repo:api', label: 'Platform / API' }
const docs = { key: 'folder:fw-docs', label: 'Docs' }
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
const SESSION_NAMES: Record<string, string> = {
  'question-2': 'Webhook retries',
  'note-1': 'Fix flaky checkout spec',
  // Two sessions of one name: at the Agent level their chips carry their workspaces.
  'question-api': 'Webhook retries'
}
// The CoS home chat after a /clear: its board question names the new session, its items the chat.
const CHAT_ROOTS: Record<string, string> = { 'chat-cos-2': 'chat-cos' }
// A project hidden while it held something, since removed from Orca.
const GONE = { key: 'repo:gone', label: 'Old prototype' }

const lookupAt = (level: InboxSourceLevel): InboxSourceLookup => ({
  level,
  place: (id) => PLACES[id] ?? null,
  homeBot: (id) => (id === WS_COS ? fixtureCos : null),
  sessionName: (entry) => SESSION_NAMES[entry.id] ?? null,
  chatRoot: (sessionId) => CHAT_ROOTS[sessionId] ?? sessionId,
  noWorkspaceLabel: 'No workspace'
})

const botItem = makeTestBotItem(77, {
  status: 'needs_you',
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
const feedEntries: SessionBoardEntry[] = [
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

const noop = (): void => {}

const openFilter = async (frame: HTMLElement): Promise<void> => {
  frame.querySelector<HTMLButtonElement>('button[aria-label^="Filter sources"]')?.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: 'mouse'
    })
  )
  await new Promise((resolve) => setTimeout(resolve, 120))
}

const clickButton =
  (name: string) =>
  async (frame: HTMLElement): Promise<void> => {
    const button = [...frame.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent?.trim() === name
    )
    button?.click()
    await new Promise((resolve) => setTimeout(resolve, 120))
  }

function Inbox({
  entries,
  withBot,
  initial,
  truncated,
  page: initialPage
}: {
  entries: SessionBoardEntry[]
  withBot: boolean
  initial: InboxSourceFilter
  truncated: boolean
  page: 'feed' | 'archive'
}): React.JSX.Element {
  const [filter, setFilter] = useState(initial)
  const [page, setPage] = useState(initialPage)
  const lookup = lookupAt(filter.level)
  const items = buildAllFeedItems(
    buildBoardFeedItems(entries, lookup),
    withBot ? [{ bot: fixtureCos, items: [botItem] }] : [],
    filter.level
  )
  const content = inboxFeedContent(
    items,
    buildBoardFeedItems(archiveEntries, lookup),
    hiddenInboxSources(filter)
  )
  const absent = [...content.hidden].flatMap((key) => (key === GONE.key ? [GONE] : []))
  const onLevelChange = (level: InboxSourceLevel): void => setFilter({ ...filter, level })
  const onSourceShownChange = (key: string, shown: boolean): void =>
    setFilter(withInboxSourceShown(filter, key, shown))
  return (
    <div className="bg-sidebar">
      {page === 'archive' ? (
        <InboxArchiveView
          archive={content.archive}
          sources={content.sources}
          hidden={content.hidden}
          absent={absent}
          level={filter.level}
          truncated={truncated}
          canShowOlder
          onShowOlder={noop}
          onBack={() => setPage('feed')}
          onDelete={() => Promise.resolve(false)}
          onLevelChange={onLevelChange}
          onSourceShownChange={onSourceShownChange}
        />
      ) : (
        <InboxFeedView
          content={content}
          level={filter.level}
          absent={absent}
          archiveTruncated={truncated}
          onSettleBoard={noop}
          onLevelChange={onLevelChange}
          onSourceShownChange={onSourceShownChange}
          onOpenArchive={() => setPage('archive')}
        />
      )}
    </div>
  )
}

function view(
  entries: SessionBoardEntry[],
  {
    withBot = false,
    filter = DEFAULT_INBOX_SOURCE_FILTER,
    truncated = false,
    page = 'feed'
  }: {
    withBot?: boolean
    filter?: InboxSourceFilter
    truncated?: boolean
    page?: 'feed' | 'archive'
  } = {}
): React.JSX.Element {
  return (
    <Inbox entries={entries} withBot={withBot} initial={filter} truncated={truncated} page={page} />
  )
}

/** The default Project level: grouped and ungrouped projects, and CoS as one chip for its item and its home session. */
export const inbox = defineFixture({
  width: 360,
  render: () => view(feedEntries, { withBot: true })
})

export const groupLevel = defineFixture({
  width: 360,
  render: () => view(feedEntries, { withBot: true, filter: { level: 'group', hidden: [] } })
})

/** Each session its own chip; the CoS home chat's item and board question share one. */
export const agentLevel = defineFixture({
  width: 360,
  render: () => view(feedEntries, { withBot: true, filter: { level: 'agent', hidden: [] } })
})

/** Docs hidden at the Project level: gone from chips, feed and count, still listed unchecked; a removed
 *  project hidden earlier is listed apart so it can be shown again. */
export const filterOpen = defineFixture({
  width: 360,
  render: () =>
    view(feedEntries, {
      withBot: true,
      filter: withInboxSourceShown(
        withInboxSourceShown(DEFAULT_INBOX_SOURCE_FILTER, docs.key, false),
        GONE.key,
        false
      )
    }),
  interact: openFilter
})

export const questionWithOptions = defineFixture({
  width: 360,
  render: () => view([options])
})

/** The archive page: chips by source, a delete on each card, and older entries to load. */
export const archivePage = defineFixture({
  width: 360,
  render: () => view([noReplies], { truncated: true, page: 'archive' })
})

export const archiveDeleteConfirm = defineFixture({
  width: 360,
  render: () => view([noReplies], { page: 'archive' }),
  interact: clickButton('Delete shown')
})

export const freeTextOpen = defineFixture({
  width: 360,
  render: () => view([noReplies]),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-session-question] button')?.click()
  }
})

export const nothingWaiting = defineFixture({
  width: 360,
  render: () => view([])
})
