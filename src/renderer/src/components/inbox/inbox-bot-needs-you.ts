// The inbox hosts' bots, and the items of those counted "Needs you", read through each bot's shared Items list
// read (one read per bot with its Items tab, re-read on that bot's item notices only).
import { useSyncExternalStore } from 'react'
import {
  readBotItemsNeedingOwner,
  readHostBots,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { botRefKey } from '@/lib/bot-hosts'
import type { Bot } from '../../../../shared/bot-types'
import { isBotItemSnoozed, type BotItem } from '../../../../shared/bots/bot-items'
import { botItemsLastRead, followBotItems } from '../bots/items/use-bot-items'
import { readInboxHosts, subscribeInboxHosts } from './inbox-hosts'

export type BotNeedsYouEntry = {
  /** As listed, so carrying the host that runs it. */
  bot: Bot
  /** Its unsnoozed Needs you items; none until its list is read. */
  items: readonly BotItem[]
  /** Its host's Needs you count while its list is unread (not yet, or failed); 0 once read. */
  unread: number
}

export type InboxBots = {
  /** Every bot the inbox hosts list, in host order. */
  all: readonly Bot[]
  /** The bots whose host counts a Needs you item, with those items. */
  needsYou: readonly BotNeedsYouEntry[]
}

type Followed = { stop: () => void; read: readonly BotItem[] | null; items: readonly BotItem[] }

const NO_ITEMS: readonly BotItem[] = []
const EMPTY: InboxBots = { all: [], needsYou: [] }
const followed = new Map<string, Followed>()
const listeners = new Set<() => void>()
let bots: InboxBots = EMPTY
let stopFollowing: (() => void) | null = null

const sameList = <T>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index])

function needsYouItems(held: Followed, bot: Bot): readonly BotItem[] {
  const read = botItemsLastRead(bot)
  if (read !== held.read) {
    held.read = read
    const now = Date.now()
    const items = (read ?? []).filter(
      (item) => item.status === 'needs_you' && !isBotItemSnoozed(item, now)
    )
    held.items = items.length > 0 ? items : NO_ITEMS
  }
  return held.items
}

/** Follows the counted bots' item lists and publishes; an unchanged answer keeps its arrays. */
function sync(): void {
  const all = readInboxHosts().flatMap((host) => readHostBots(host.hostId))
  const counted = all.filter((bot) => (readBotItemsNeedingOwner(bot) ?? 0) > 0)
  const keys = new Set(counted.map(botRefKey))
  for (const [key, held] of followed) {
    if (!keys.has(key)) {
      held.stop()
      followed.delete(key)
    }
  }
  const needsYou = counted.map((bot) => {
    const key = botRefKey(bot)
    let held = followed.get(key)
    if (!held) {
      const added: Followed = { stop: () => {}, read: null, items: NO_ITEMS }
      followed.set(key, added)
      added.stop = followBotItems(bot, sync)
      held = added
    }
    const items = needsYouItems(held, bot)
    const unread = held.read === null ? (readBotItemsNeedingOwner(bot) ?? 0) : 0
    return { bot, items, unread }
  })
  const sameNeedsYou =
    needsYou.length === bots.needsYou.length &&
    needsYou.every(
      ({ bot, items, unread }, index) =>
        bot === bots.needsYou[index].bot &&
        items === bots.needsYou[index].items &&
        unread === bots.needsYou[index].unread
    )
  const next = {
    all: sameList(all, bots.all) ? bots.all : all,
    needsYou: sameNeedsYou ? bots.needsYou : needsYou
  }
  if (next.all !== bots.all || next.needsYou !== bots.needsYou) {
    bots = next
    listeners.forEach((listener) => listener())
  }
}

function subscribeInboxBots(listener: () => void): () => void {
  listeners.add(listener)
  if (!stopFollowing) {
    const stopCatalog = subscribeToBotChanges(sync)
    const stopHosts = subscribeInboxHosts(sync)
    stopFollowing = () => {
      stopCatalog()
      stopHosts()
    }
    sync()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopFollowing?.()
      stopFollowing = null
      followed.forEach((held) => held.stop())
      followed.clear()
      bots = EMPTY
    }
  }
}

const readInboxBots = (): InboxBots => bots

/** The inbox hosts' bots and their Needs you items, followed while any reader holds them. */
export function useInboxBots(): InboxBots {
  return useSyncExternalStore(subscribeInboxBots, readInboxBots, readInboxBots)
}
