// Inbox sources with what waits in each, named apart where two would read the same.
import { parseInboxSourceKey } from '../../../../shared/session-board/inbox-source-key'
import type { FeedItem, FeedSource } from './all-owner-feed-items'
import { tellSourceHostsApart } from './inbox-host-labels'

export type InboxSourceCount = { source: FeedSource; count: number }

type CountedSource = InboxSourceCount & { place: string; firstAt: number }

// Only Agent-level sources are sessions; a bot avatar already tells a bot's from a workspace's.
const sameKindLabel = ({ key, label, bot }: FeedSource): string | null =>
  parseInboxSourceKey(key)?.kind === 'session' ? `${bot ? 'bot' : 'workspace'}\n${label}` : null

/** Sessions of one kind that share a label get `suffix` after it, where it adds something. */
function tellApart(
  all: readonly CountedSource[],
  suffix: (held: CountedSource) => string | null
): CountedSource[] {
  const seen = new Set<string>()
  const shared = new Set<string>()
  for (const { source } of all) {
    const label = sameKindLabel(source)
    if (label !== null) {
      ;(seen.has(label) ? shared : seen).add(label)
    }
  }
  return all.map((held) => {
    const label = sameKindLabel(held.source)
    const extra = label !== null && shared.has(label) ? suffix(held) : null
    return extra
      ? { ...held, source: { ...held.source, label: `${held.source.label} · ${extra}` } }
      : held
  })
}

/**
 * Each source in the order it first appears in `counted`, then those only in `listed` at 0. Agent sessions
 * of the same kind (a bot's, or a workspace's) that share a label get their workspace after it, and any
 * still alike when each first wrote, by `startLabel`.
 */
export function inboxSourceCounts(
  counted: readonly FeedItem[],
  listed: readonly FeedItem[] = [],
  startLabel?: (at: number) => string
): InboxSourceCount[] {
  const counts = new Map<string, CountedSource>()
  const add = (item: FeedItem, step: number): void => {
    const held = counts.get(item.source.key)
    if (held) {
      held.count += step
      held.firstAt = Math.min(held.firstAt, item.sortAt)
    } else {
      counts.set(item.source.key, {
        source: item.source,
        count: step,
        place: item.label,
        firstAt: item.sortAt
      })
    }
  }
  counted.forEach((item) => add(item, 1))
  listed.forEach((item) => add(item, 0))
  const placed = tellApart(tellSourceHostsApart([...counts.values()]), ({ source, place }) =>
    place !== source.label ? place : null
  )
  const apart = startLabel ? tellApart(placed, ({ firstAt }) => startLabel(firstAt)) : placed
  return apart.map(({ source, count }) => ({ source, count }))
}
