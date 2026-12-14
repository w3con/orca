import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import {
  readBotItemsNeedingOwner,
  readHostBots,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { botRefKey, callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type { SessionBoardHost } from './session-board-hosts'

export type BotNeedsYouEntry = {
  /** As listed, so carrying the host that runs it. */
  bot: Bot
  items: readonly BotItem[]
}

let keptLists: readonly (readonly Bot[])[] = []
let keptBots: readonly Bot[] = []

/** Every bot the board hosts list, in host order; the same array while every host's list is the same, as
 *  useSyncExternalStore needs. */
export function readBoardHostBots(hosts: readonly SessionBoardHost[]): readonly Bot[] {
  const lists = hosts.map((host) => readHostBots(host.hostId))
  if (lists.length === 1) {
    return lists[0]
  }
  if (lists.length !== keptLists.length || lists.some((list, index) => list !== keptLists[index])) {
    keptLists = lists
    keptBots = lists.flat()
  }
  return keptBots
}

let cachedKey = ''
let cachedBots: readonly Bot[] = []

// useSyncExternalStore needs the same array back until the bots or their counts change.
function readBotsWithNeedsYou(hosts: readonly SessionBoardHost[]): readonly Bot[] {
  const bots = readBoardHostBots(hosts).filter((bot) => (readBotItemsNeedingOwner(bot) ?? 0) > 0)
  const key = bots
    .map((bot) => `${botRefKey(bot)}:${bot.name}:${readBotItemsNeedingOwner(bot)}`)
    .join('|')
  if (key !== cachedKey) {
    cachedKey = key
    cachedBots = bots
  }
  return cachedBots
}

const NO_BOTS: readonly Bot[] = []
const ITEMS_KINDS = ['items', 'workers'] as const

function fetchBotItems(bot: Bot): Promise<readonly [string, readonly BotItem[]]> {
  return callBotRpc<{ items: readonly BotItem[] }>(bot, 'bots.items.owner.list', {
    botId: bot.id,
    needsYouOnly: true
  }).then((r) => [botRefKey(bot), r.items] as const)
}

/** The board hosts' bots that have unsnoozed needs-you items, for the Inbox feed. Re-fetches when the bot catalog
 *  changes or items/workers events fire; `enabled`: false fetches nothing. */
export function useBotNeedsYouItems(
  hosts: readonly SessionBoardHost[],
  enabled = true
): readonly BotNeedsYouEntry[] {
  const read = useCallback(() => readBotsWithNeedsYou(hosts), [hosts])
  const listed = useSyncExternalStore(subscribeToBotChanges, read, () => NO_BOTS)
  const botsWithNeedsYou = enabled ? listed : NO_BOTS
  const [itemsByBot, setItemsByBot] = useState<ReadonlyMap<string, readonly BotItem[]>>(new Map())

  useEffect(() => {
    if (botsWithNeedsYou.length === 0) {
      setItemsByBot(new Map())
      return
    }
    const listedKeys = new Set(botsWithNeedsYou.map(botRefKey))
    setItemsByBot((prev) => new Map([...prev].filter(([key]) => listedKeys.has(key))))
    let live = true
    // Each bot's newest read wins, so an older answer landing late never replaces a newer one.
    const latest = new Map<string, number>()
    const load = (bots: readonly Bot[]): void => {
      const asked = bots.map((bot) => {
        const key = botRefKey(bot)
        const turn = (latest.get(key) ?? 0) + 1
        latest.set(key, turn)
        return [key, turn] as const
      })
      // One unreachable host never hides another's items.
      void Promise.allSettled(bots.map(fetchBotItems)).then((results) => {
        const fresh = results.flatMap((result, index) => {
          if (result.status === 'rejected') {
            console.warn('Failed to read bot needs-you items:', result.reason)
            return []
          }
          const [key, turn] = asked[index]
          return latest.get(key) === turn ? [result.value] : []
        })
        if (live && fresh.length > 0) {
          setItemsByBot((prev) => new Map([...prev, ...fresh]))
        }
      })
    }
    load(botsWithNeedsYou)
    // A follow-up question keeps the status and the count, so the catalog alone never reports it.
    const stop = onBotsChanged(
      (hostId, change) => {
        const affected = botsWithNeedsYou.filter(
          (bot) => bot.hostId === hostId && (!change?.botIds || change.botIds.includes(bot.id))
        )
        if (affected.length > 0) {
          load(affected)
        }
      },
      undefined,
      { kinds: ITEMS_KINDS }
    )
    return () => {
      live = false
      stop()
    }
  }, [botsWithNeedsYou])

  return botsWithNeedsYou.map((bot) => ({ bot, items: itemsByBot.get(botRefKey(bot)) ?? [] }))
}
