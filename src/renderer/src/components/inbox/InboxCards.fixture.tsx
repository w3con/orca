import { dismissQuickReplyNavTip } from '../bots/items/BotItemQuickReplyNavTip'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { NativeChatFileLinkExistenceContext } from '../native-chat/links/actions/native-chat-file-link-existence'
import { NativeChatLinkClickContext } from '../native-chat/links/actions/native-chat-link-click-context'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { InboxDayList } from './InboxDayList'
import { InboxArchiveView } from './InboxArchiveView'
import { archivedAt, InboxArchiveCard } from './InboxArchiveCard'
import { InboxNoteCard } from './InboxNoteCard'
import { InboxQuestionCard } from './InboxQuestionCard'
import { buildInboxEntryFeedItems, inboxFeedContent } from './all-owner-feed-items'
import { lookupAt } from './inbox-feed-entries-fixture'
import { useInboxArchiveDelete } from './use-inbox-archive-delete'
import { onLocalHost } from './inbox-server-entries-fixture'
import {
  archivePage,
  archived,
  botReference,
  cosBot,
  cosChat,
  longTitle,
  plainLines,
  plainParagraph,
  question
} from './inbox-cards-fixture'

const noop = (): void => {}
const done = (): Promise<void> => Promise.resolve()

// No host in a fixture: the cards' own paths count as existing files, and a click goes nowhere.
const FIXTURE_FILES = new Set([
  '~/reports/weekly/2026-w50.md',
  '/Users/sam/work/infra/logs/renew-2026.12.log'
])
const fixtureFiles = {
  check: (link: { pathText: string }) => FIXTURE_FILES.has(link.pathText),
  peek: () => false
}
const linkExistence = {
  watch: () => ({ subscribe: () => () => {}, getSnapshot: () => fixtureFiles }),
  recheck: noop
}
const preventLinkDefault = (event: { preventDefault: () => void }): void => event.preventDefault()

function FileLinks({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <NativeChatFileLinkExistenceContext value={linkExistence}>
      <NativeChatLinkClickContext value={preventLinkDefault}>{children}</NativeChatLinkClickContext>
    </NativeChatFileLinkExistenceContext>
  )
}

type Card =
  | { key: string; kind: 'bot'; at: number }
  | { key: string; kind: 'open' | 'archived'; at: number; entry: OwnerInboxEntry }

const open = (entry: OwnerInboxEntry): Card => ({
  key: entry.id,
  kind: 'open',
  at: entry.createdAt,
  entry
})

// Every card kind in one feed, newest first, across Today, Yesterday, a weekday and older dates.
const cards: Card[] = [
  open(question),
  { key: 'bot', kind: 'bot' as const, at: botReference.lastActivityAt },
  open(plainLines),
  open(plainParagraph),
  open(longTitle),
  ...archived.map((entry): Card => ({
    key: entry.id,
    kind: 'archived',
    at: archivedAt(entry),
    entry
  }))
].sort((a, b) => b.at - a.at)

function renderCard(card: Card): React.JSX.Element {
  if (card.kind === 'bot') {
    return (
      <BotNeedsYouItemCard
        bot={cosBot}
        item={botReference}
        chat={cosChat}
        at={card.at}
        onAnswer={done}
        onCancel={done}
      />
    )
  }
  if (card.kind === 'archived') {
    return (
      <InboxArchiveCard
        entry={card.entry}
        hostId="local"
        session="Platform / App"
        deleting={false}
        onDelete={noop}
      />
    )
  }
  return card.entry.kind === 'question' ? (
    <InboxQuestionCard
      entry={card.entry}
      hostId="local"
      session="Platform / App · login-flow"
      onAnswer={done}
      onDismiss={done}
    />
  ) : (
    <InboxNoteCard entry={card.entry} hostId="local" session="Docs" onRead={done} />
  )
}

/** One layout for every kind: meta row, title, body from one left edge, under day headings. */
export const allKinds = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => (
    <FileLinks>
      <div className="bg-sidebar px-2 py-3">
        <InboxDayList items={cards} at={(card) => card.at} render={renderCard} />
      </div>
    </FileLinks>
  )
})

/** The same feed from its third card: a shot stops at the 900 px viewport. */
export const allKindsOlder = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => (
    <FileLinks>
      <div className="bg-sidebar px-2 py-3">
        <InboxDayList items={cards.slice(2)} at={(card) => card.at} render={renderCard} />
      </div>
    </FileLinks>
  )
})

const NO_FILTER = {
  level: 'project',
  absent: [],
  onLevelChange: noop,
  onSourceShownChange: noop
} as const

function ArchiveDays(): React.JSX.Element {
  const items = buildInboxEntryFeedItems(onLocalHost(archivePage), lookupAt('project'))
  const content = inboxFeedContent([], items, new Set())
  const deletes = useInboxArchiveDelete(content.archiveAll, () => Promise.resolve([]))
  return (
    <div className="bg-sidebar">
      <InboxArchiveView
        content={content}
        filter={NO_FILTER}
        deletes={deletes}
        truncated={false}
        canShowOlder={false}
        onShowOlder={noop}
        onBack={noop}
      />
    </div>
  )
}

/** The archive page under its day headings, by when each entry was closed. */
export const archiveDays = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => <ArchiveDays />
})
