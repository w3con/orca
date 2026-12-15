import { dismissQuickReplyNavTip } from '../bots/items/BotItemQuickReplyNavTip'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { InboxDayList } from './InboxDayList'
import { InboxNoteCard } from './InboxNoteCard'
import { InboxQuestionCard } from './InboxQuestionCard'
import {
  botFeedItem,
  decision,
  feedItem,
  freeText,
  longTitle,
  plainLines,
  withOptions
} from './inbox-cards-fixture'
import type { FeedItem } from './all-owner-feed-items'

const done = (): Promise<void> => Promise.resolve()

const items: FeedItem[] = [
  ...[withOptions, plainLines, freeText, decision, longTitle].map((entry) => feedItem(entry)),
  botFeedItem
].sort((a, b) => b.sortAt - a.sortAt)

const card = (item: FeedItem): React.JSX.Element => {
  if (item.kind === 'bot') {
    return (
      <BotNeedsYouItemCard
        key={item.key}
        bot={item.bot}
        item={item.item}
        chat={item.chat}
        at={item.sortAt}
        onAnswer={done}
        onCancel={done}
      />
    )
  }
  const { key, entry, label } = item
  return entry.kind === 'question' ? (
    <InboxQuestionCard key={key} entry={entry} session={label} onAnswer={done} onDismiss={done} />
  ) : (
    <InboxNoteCard key={key} entry={entry} session={label} onRead={done} />
  )
}

/** Questions, notes and a bot's question under day headings: quick replies, free text, a note with a decision, a long title. */
export const allKinds = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => (
    <div className="bg-sidebar px-2 py-3">
      <InboxDayList items={items} at={(item) => item.sortAt} render={card} />
    </div>
  )
})
