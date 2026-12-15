// One Inbox page, the feed or its archive: the header, the cards under day headings (or why there are none),
// and what the page keeps below them.
import { InboxDayList } from './InboxDayList'
import { InboxPageHeader } from './InboxPageHeader'

export function InboxPage<T extends { key: string }>({
  page,
  onBack,
  actions,
  notice,
  items,
  at,
  render,
  empty,
  footer,
  bottom
}: {
  page: 'feed' | 'archive'
  onBack?: () => void
  /** At the right of the header. */
  actions?: React.ReactNode
  /** Under the title, e.g. an action's refusal. */
  notice?: React.ReactNode
  items: readonly T[]
  at: (item: T) => number
  render: (item: T) => React.JSX.Element
  /** Why the page shows no card. */
  empty: React.ReactNode
  /** Under the cards, scrolled with them. */
  footer?: React.ReactNode
  /** Pinned under the cards. */
  bottom?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxPageHeader page={page} onBack={onBack} actions={actions}>
        {notice}
      </InboxPageHeader>
      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-2">
        {items.length > 0 ? (
          <InboxDayList items={items} at={at} render={render} />
        ) : (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">{empty}</p>
        )}
        {footer}
      </div>
      {bottom}
    </div>
  )
}
