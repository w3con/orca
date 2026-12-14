import { defineFixture } from '../../component-fixtures/component-fixture'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { InboxDayList } from './InboxDayList'
import { InboxArchiveView } from './SessionBoardArchive'
import { archivedAt, SessionBoardArchiveCard } from './SessionBoardArchiveCard'
import { SessionNoteCard } from './SessionNoteCard'
import { SessionQuestionCard } from './SessionQuestionCard'
import { buildBoardFeedItems, inboxFeedContent } from './all-owner-feed-items'
import { lookupAt } from './inbox-feed-entries-fixture'
import {
  archivePage,
  archived,
  botReference,
  cosBot,
  longTitle,
  plainLines,
  plainParagraph,
  question
} from './inbox-cards-fixture'

const noop = (): void => {}
const LOCAL = { kind: 'local' } as const

type Card =
  | { key: string; kind: 'bot'; at: number }
  | { key: string; kind: 'open' | 'archived'; at: number; entry: SessionBoardEntry }

const open = (entry: SessionBoardEntry): Card => ({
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
    return <BotNeedsYouItemCard bot={cosBot} item={botReference} at={card.at} />
  }
  if (card.kind === 'archived') {
    return (
      <SessionBoardArchiveCard
        entry={card.entry}
        session="Platform / App"
        deleting={false}
        onDelete={noop}
      />
    )
  }
  return card.entry.kind === 'question' ? (
    <SessionQuestionCard
      entry={card.entry}
      target={LOCAL}
      session="Platform / App · login-flow"
      onSettled={noop}
    />
  ) : (
    <SessionNoteCard entry={card.entry} target={LOCAL} session="Docs" onSettled={noop} />
  )
}

/** One layout for every kind: meta row, title, body from one left edge, under day headings. */
export const allKinds = defineFixture({
  width: 360,
  render: () => (
    <div className="bg-sidebar px-2 py-3">
      <InboxDayList items={cards} at={(card) => card.at} render={renderCard} />
    </div>
  )
})

/** The same feed from its third card: a shot stops at the 900 px viewport. */
export const allKindsOlder = defineFixture({
  width: 360,
  render: () => (
    <div className="bg-sidebar px-2 py-3">
      <InboxDayList items={cards.slice(2)} at={(card) => card.at} render={renderCard} />
    </div>
  )
})

/** The archive page under its day headings, by when each entry was closed. */
export const archiveDays = defineFixture({
  width: 360,
  render: () => {
    const items = buildBoardFeedItems(archivePage, lookupAt('project'))
    const content = inboxFeedContent([], items, new Set())
    return (
      <div className="bg-sidebar">
        <InboxArchiveView
          archive={content.archive}
          archiveAll={content.archiveAll}
          sources={content.sources}
          hidden={content.hidden}
          absent={[]}
          level="project"
          truncated={false}
          canShowOlder={false}
          onShowOlder={noop}
          onBack={noop}
          onDelete={() => Promise.resolve(false)}
          onLevelChange={noop}
          onSourceShownChange={noop}
        />
      </div>
    )
  }
})
