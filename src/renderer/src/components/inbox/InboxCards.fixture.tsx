import { dismissQuickReplyNavTip } from '../bots/items/BotItemQuickReplyNavTip'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { InboxDayList } from './InboxDayList'
import { InboxPage } from './InboxPage'
import { InboxNoteCard } from './InboxNoteCard'
import { InboxQuestionCard } from './InboxQuestionCard'
import { decision, freeText, longTitle, plainLines, withOptions } from './inbox-cards-fixture'

const done = (): Promise<void> => Promise.resolve()

const SESSIONS: Record<string, string> = {
  [withOptions.id]: 'App',
  [freeText.id]: 'API',
  [longTitle.id]: 'Infra',
  [plainLines.id]: 'Docs',
  [decision.id]: 'App'
}

const items = [withOptions, plainLines, freeText, decision, longTitle]
  .map((entry) => ({ key: entry.id, entry }))
  .sort((a, b) => b.entry.createdAt - a.entry.createdAt)

const card = ({ entry }: { entry: OwnerInboxEntry }): React.JSX.Element =>
  entry.kind === 'question' ? (
    <InboxQuestionCard
      key={entry.id}
      entry={entry}
      session={SESSIONS[entry.id] ?? 'App'}
      onAnswer={done}
      onDismiss={done}
    />
  ) : (
    <InboxNoteCard
      key={entry.id}
      entry={entry}
      session={SESSIONS[entry.id] ?? 'App'}
      onRead={done}
    />
  )

/** Questions and notes under day headings: quick replies, free text, a note with a decision, a long title. */
export const allKinds = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => (
    <div className="bg-sidebar px-2 py-3">
      <InboxDayList items={items} at={({ entry }) => entry.createdAt} render={card} />
    </div>
  )
})

/** The panel with its header and what waits in it. */
export const panel = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => (
    <div className="bg-sidebar">
      <InboxPage
        items={items}
        at={({ entry }) => entry.createdAt}
        render={card}
        empty="Nothing is waiting for you across your workspaces."
      />
    </div>
  )
})
