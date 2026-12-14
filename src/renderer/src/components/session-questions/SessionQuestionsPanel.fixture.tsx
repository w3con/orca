import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { fixtureCos } from '../../component-fixtures/fixture-bot-panel'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { BotItem } from '../../../../shared/bots/bot-items'
import {
  DEFAULT_INBOX_SOURCE_FILTER,
  hiddenInboxSources,
  withInboxSourceShown,
  type InboxSourceFilter,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import { InboxFeedView } from './SessionQuestionsPanel'
import { InboxArchiveView } from './SessionBoardArchive'
import { buildAllFeedItems, buildBoardFeedItems, inboxFeedContent } from './all-owner-feed-items'
import { inboxStartLabel } from './inbox-source-label'
import {
  app,
  archiveEntries,
  botChatEntries,
  botChatItem,
  botItem,
  docs,
  feedEntries,
  GONE,
  LONG_PROJECT,
  lookupAt,
  moreEntries,
  noReplies,
  options
} from './inbox-feed-entries-fixture'
import { onLocalHost, serverEntries, withServerPlaces } from './inbox-server-entries-fixture'
import type { HostedBoardEntry } from './use-all-workspaces-board'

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

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 120))

const sourceRow = (frame: HTMLElement, label: string): HTMLElement | undefined =>
  [...frame.ownerDocument.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].find((row) =>
    row.textContent?.startsWith(label)
  )

/** Keyboard focus on a Show row: its count gives way to the trash. */
const focusSourceRow = async (frame: HTMLElement): Promise<void> => {
  await openFilter(frame)
  sourceRow(frame, app.label)?.focus()
  await settle()
}

const confirmSourceDelete = async (frame: HTMLElement): Promise<void> => {
  await openFilter(frame)
  sourceRow(frame, LONG_PROJECT)
    ?.querySelector<HTMLButtonElement>('button[aria-label^="Delete"]')
    ?.click()
  await settle()
}

function Inbox({
  entries,
  remote,
  bots,
  initial,
  truncated,
  page: initialPage
}: {
  entries: SessionBoardEntry[]
  remote: HostedBoardEntry[]
  bots: BotItem[]
  initial: InboxSourceFilter
  truncated: boolean
  page: 'feed' | 'archive'
}): React.JSX.Element {
  const [filter, setFilter] = useState(initial)
  const [page, setPage] = useState(initialPage)
  const lookup = withServerPlaces(lookupAt(filter.level))
  const items = buildAllFeedItems(
    buildBoardFeedItems([...onLocalHost(entries), ...remote], lookup),
    bots.length > 0 ? [{ bot: fixtureCos, items: bots }] : [],
    lookup
  )
  const content = inboxFeedContent(
    items,
    buildBoardFeedItems(onLocalHost(archiveEntries), lookup),
    hiddenInboxSources(filter),
    inboxStartLabel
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
          archiveAll={content.archiveAll}
          sources={content.sources}
          hidden={content.hidden}
          absent={absent}
          level={filter.level}
          truncated={truncated}
          canShowOlder
          onShowOlder={noop}
          onBack={() => setPage('feed')}
          onDelete={() => Promise.resolve([])}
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
          onDelete={() => Promise.resolve([])}
        />
      )}
    </div>
  )
}

function view(
  entries: SessionBoardEntry[],
  {
    withBot = false,
    remote = [],
    bots = withBot ? [botItem] : [],
    filter = DEFAULT_INBOX_SOURCE_FILTER,
    truncated = false,
    page = 'feed'
  }: {
    withBot?: boolean
    remote?: HostedBoardEntry[]
    bots?: BotItem[]
    filter?: InboxSourceFilter
    truncated?: boolean
    page?: 'feed' | 'archive'
  } = {}
): React.JSX.Element {
  return (
    <Inbox
      entries={entries}
      remote={remote}
      bots={bots}
      initial={filter}
      truncated={truncated}
      page={page}
    />
  )
}

/** The default Project level: grouped and ungrouped projects, and CoS as one chip for its item and its home session. */
export const inbox = defineFixture({
  width: 360,
  render: () => view(feedEntries, { withBot: true })
})

/** More sources than fit: one row that scrolls, faded at its edge; the bot's chip leads with its avatar,
 *  and the project named like the bot keeps its plain name. */
export const crowded = defineFixture({
  width: 360,
  render: () => view([...feedEntries, ...moreEntries('open')], { withBot: true })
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

/** The filter on the feed: open counts at rest, and a delete for each source's archive. */
export const feedMenuConfirm = defineFixture({
  width: 360,
  render: () => view([...feedEntries, ...moreEntries('open')], { withBot: true }),
  interact: confirmSourceDelete
})

/** Several chats of one bot at the Agent level: each by its name, or unnamed by its start. */
export const agentLevelChats = defineFixture({
  width: 360,
  render: () =>
    view([...botChatEntries, feedEntries[4]], {
      bots: [botItem, botChatItem],
      filter: { level: 'agent', hidden: [] }
    }),
  interact: openFilter
})

/** One source: All and its chip still show. */
export const singleSource = defineFixture({
  width: 360,
  render: () => view([noReplies])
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

/** The archive page's filter: archived counts, sorted, and a delete per source. */
export const archiveMenuOpen = defineFixture({
  width: 360,
  render: () => view([noReplies], { page: 'archive' }),
  interact: openFilter
})

export const archiveMenuRowFocused = defineFixture({
  width: 360,
  render: () => view([noReplies], { page: 'archive' }),
  interact: focusSourceRow
})

/** The row turned into its own confirm, Delete first. */
export const archiveMenuConfirm = defineFixture({
  width: 360,
  render: () => view([noReplies], { page: 'archive' }),
  interact: confirmSourceDelete
})

export const freeTextOpen = defineFixture({
  width: 360,
  render: () => view([noReplies]),
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-session-question] button')?.click()
  }
})

/** Unread notes on the feed: the read-all action left of the filter, named by its tooltip. */
export const markAllReadHover = defineFixture({
  width: 360,
  render: () => view(feedEntries, { withBot: true }),
  interact: async (frame) => {
    const button = frame.querySelector<HTMLButtonElement>('button[aria-label^="Mark "]')
    button?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }))
    await new Promise((resolve) => setTimeout(resolve, 900))
  }
})

/** Questions and a bot's ask only: no note to read, so no read-all action. */
export const questionsOnly = defineFixture({
  width: 360,
  render: () =>
    view(
      feedEntries.filter((entry) => entry.kind === 'question'),
      { withBot: true }
    )
})

/** A paired server's entries: its twin of a local workspace carries the server's name, on its card and its
 *  chip; its own workspace, named like nothing else, doesn't. */
export const pairedServer = defineFixture({
  width: 360,
  render: () => view(feedEntries.slice(0, 2), { remote: serverEntries })
})

export const nothingWaiting = defineFixture({
  width: 360,
  render: () => view([])
})
