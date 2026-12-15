// One Inbox page, the feed or its archive: the header with the filter and source chips, the cards under day
// headings (or why there are none), and what the page keeps below them.
import type { InboxSourceLevel } from '../../../../shared/owner-inbox/inbox-source-filter'
import type { FeedItem, FeedSource } from './all-owner-feed-items'
import type { InboxSourceCount } from './inbox-source-counts'
import { InboxDayList } from './InboxDayList'
import { InboxPageHeader } from './InboxPageHeader'
import { InboxSourceChips, useSelectedSource } from './InboxSourceChips'
import { InboxSourceFilterMenu } from './InboxSourceFilterMenu'
import type { InboxArchiveDeletes } from './use-inbox-archive-delete'

/** The filter both pages share: the level sources group at, and which sources show. */
export type InboxFilterControls = {
  level: InboxSourceLevel
  /** Hidden sources the Inbox holds nothing of now, listed so they can be shown again. */
  absent: readonly FeedSource[]
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
}

/** The chip picked (null for All), how to change it, and the items it shows. */
export type InboxChipSelection<T> = {
  selected: string | null
  onSelect: (key: string | null) => void
  shown: readonly T[]
}

/** The items of the chip picked, or all of them. */
export function useChipSelection<T extends FeedItem>(
  chips: readonly InboxSourceCount[],
  items: readonly T[]
): InboxChipSelection<T> {
  const [selected, onSelect] = useSelectedSource(chips)
  return {
    selected,
    onSelect,
    shown: selected ? items.filter((item) => item.source.key === selected) : items
  }
}

export function InboxPage<T extends FeedItem>({
  page,
  onBack,
  actions,
  notice,
  rows,
  filter,
  deletes,
  selection,
  total,
  at,
  render,
  empty,
  footer,
  bottom
}: {
  page: 'feed' | 'archive'
  onBack?: () => void
  /** Before the filter. */
  actions?: React.ReactNode
  /** Above the chips, e.g. an action's refusal. */
  notice?: React.ReactNode
  /** The filter's rows; the shown ones are the chips. */
  rows: { shown: readonly InboxSourceCount[]; hidden: readonly InboxSourceCount[] }
  filter: InboxFilterControls
  deletes: Pick<InboxArchiveDeletes, 'idsOf' | 'remove'>
  selection: InboxChipSelection<T>
  /** What All counts. */
  total: number
  at: (item: T) => number
  render: (item: T) => React.JSX.Element
  /** Why the page shows no card. */
  empty: React.ReactNode
  /** Under the cards, scrolled with them. */
  footer?: React.ReactNode
  /** Pinned under the cards. */
  bottom?: React.ReactNode
}): React.JSX.Element {
  const { selected, onSelect, shown } = selection
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxPageHeader
        page={page}
        onBack={onBack}
        actions={
          <>
            {actions}
            <InboxSourceFilterMenu
              level={filter.level}
              shown={rows.shown}
              hidden={rows.hidden}
              onLevelChange={filter.onLevelChange}
              onSourceShownChange={filter.onSourceShownChange}
              archive={{ idsOf: deletes.idsOf, onDelete: deletes.remove }}
            />
          </>
        }
      >
        {notice}
        <InboxSourceChips
          chips={rows.shown}
          total={total}
          selected={selected}
          onSelect={onSelect}
        />
      </InboxPageHeader>
      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-2">
        {shown.length > 0 ? (
          <InboxDayList items={shown} at={at} render={render} />
        ) : (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">{empty}</p>
        )}
        {footer}
      </div>
      {bottom}
    </div>
  )
}
