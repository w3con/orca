// A paired server's place named like a place on another computer carries its server's name; elsewhere none.
import type { FeedItem } from './all-owner-feed-items'
import type { InboxSourceCount } from './inbox-source-counts'

const itemHost = (item: FeedItem): string =>
  item.kind === 'entry' ? item.host.hostId : item.bot.hostId

/** Sources sharing a label with another source: a paired server's gets that server's name after it. */
export function tellSourceHostsApart<T extends InboxSourceCount>(counts: readonly T[]): T[] {
  const seen = new Map<string, number>()
  for (const { source } of counts) {
    seen.set(source.label, (seen.get(source.label) ?? 0) + 1)
  }
  return counts.map((held) =>
    held.source.host && (seen.get(held.source.label) ?? 0) > 1
      ? { ...held, source: { ...held.source, label: `${held.source.label} · ${held.source.host}` } }
      : held
  )
}

/** Names a card's source line apart where a card from another computer reads the same. */
export function tellItemHostsApart(all: readonly FeedItem[]): <T extends FeedItem>(item: T) => T {
  const hostsByLabel = new Map<string, Set<string>>()
  for (const item of all) {
    const hosts = hostsByLabel.get(item.label) ?? new Set<string>()
    hosts.add(itemHost(item))
    hostsByLabel.set(item.label, hosts)
  }
  return (item) =>
    item.kind === 'entry' && item.host.name && (hostsByLabel.get(item.label)?.size ?? 0) > 1
      ? { ...item, label: `${item.label} · ${item.host.name}` }
      : item
}
