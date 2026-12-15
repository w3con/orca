import { dismissQuickReplyNavTip } from '../bots/items/BotItemQuickReplyNavTip'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { InboxDayList } from './InboxDayList'
import { InboxNoteCard } from './InboxNoteCard'
import { InboxQuestionCard } from './InboxQuestionCard'
import {
  decision,
  feedItem,
  freeText,
  longTitle,
  plainLines,
  withOptions
} from './inbox-cards-fixture'
import type { InboxFeedItem } from './use-inbox-feed'

const done = (): Promise<void> => Promise.resolve()

const items = [withOptions, plainLines, freeText, decision, longTitle]
  .map((entry) => feedItem(entry))
  .sort((a, b) => b.sortAt - a.sortAt)

const card = ({ key, entry, label }: InboxFeedItem): React.JSX.Element =>
  entry.kind === 'question' ? (
    <InboxQuestionCard key={key} entry={entry} session={label} onAnswer={done} onDismiss={done} />
  ) : (
    <InboxNoteCard key={key} entry={entry} session={label} onRead={done} />
  )

/** Questions and notes under day headings: quick replies, free text, a note with a decision, a long title. */
export const allKinds = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => (
    <div className="bg-sidebar px-2 py-3">
      <InboxDayList items={items} at={(item) => item.sortAt} render={card} />
    </div>
  )
})
