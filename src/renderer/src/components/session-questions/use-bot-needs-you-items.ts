import { useEffect, useState, useSyncExternalStore } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import {
  readBotItemsNeedingOwner,
  readHostBots,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'

type LocalBot = Bot & { hostId: typeof LOCAL_EXECUTION_HOST_ID }

export type BotNeedsYouEntry = {
  bot: LocalBot
  items: readonly BotItem[]
}

let cachedKey = ''
let cachedBots: readonly LocalBot[] = []

// useSyncExternalStore needs the same array back until the bots or their counts change.
function readLocalBotsWithNeedsYou(): readonly LocalBot[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: readHostBots('local') returns local bots.
  const bots = readHostBots(LOCAL_EXECUTION_HOST_ID).filter(
    (bot) => (readBotItemsNeedingOwner(bot) ?? 0) > 0
  ) as LocalBot[]
  const key = bots.map((bot) => `${bot.id}:${bot.name}:${readBotItemsNeedingOwner(bot)}`).join('|')
  if (key !== cachedKey) {
    cachedKey = key
    cachedBots = bots
  }
  return cachedBots
}

const NO_BOTS: readonly LocalBot[] = []
const ITEMS_KINDS = ['items', 'workers'] as const

function fetchBotItems(bot: LocalBot): Promise<readonly [string, readonly BotItem[]]> {
  return callBotRpc<{ items: readonly BotItem[] }>(bot, 'bots.items.owner.list', {
    botId: bot.id,
    needsYouOnly: true
  }).then((r) => [bot.id, r.items] as const)
}

/** Local bots that have unsnoozed needs-you items, for the Inbox feed. Re-fetches when the bot catalog changes or items/workers events fire; `enabled`: false fetches nothing. */
export function useBotNeedsYouItems(enabled = true): readonly BotNeedsYouEntry[] {
  const listed = useSyncExternalStore(
    subscribeToBotChanges,
    readLocalBotsWithNeedsYou,
    () => NO_BOTS
  )
  const botsWithNeedsYou = enabled ? listed : NO_BOTS
  const [itemsByBotId, setItemsByBotId] = useState<ReadonlyMap<string, readonly BotItem[]>>(
    new Map()
  )

  useEffect(() => {
    if (botsWithNeedsYou.length === 0) {
      setItemsByBotId(new Map())
      return
    }
    let live = true
    void Promise.all(botsWithNeedsYou.map(fetchBotItems))
      .then((entries) => {
        if (live) {
          setItemsByBotId(new Map(entries))
        }
      })
      .catch((error) => console.warn('Failed to read bot needs-you items:', error))
    return () => {
      live = false
    }
  }, [botsWithNeedsYou])

  // A follow-up question keeps the status and the count, so the catalog alone never reports it.
  useEffect(() => {
    if (botsWithNeedsYou.length === 0) {
      return
    }
    const stop = onBotsChanged(
      (_host, change) => {
        const affected = botsWithNeedsYou.filter(
          (bot) => !change?.botIds || change.botIds.includes(bot.id)
        )
        if (affected.length === 0) {
          return
        }
        void Promise.all(affected.map(fetchBotItems))
          .then((entries) => {
            setItemsByBotId((prev) => new Map([...prev, ...entries]))
          })
          .catch((error) => console.warn('Failed to re-fetch bot items on change:', error))
      },
      LOCAL_EXECUTION_HOST_ID,
      { kinds: ITEMS_KINDS }
    )
    return stop
  }, [botsWithNeedsYou])

  return botsWithNeedsYou.map((bot) => ({
    bot,
    items: itemsByBotId.get(bot.id) ?? []
  }))
}
