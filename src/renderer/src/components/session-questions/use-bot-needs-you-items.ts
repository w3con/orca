import { useEffect, useState, useSyncExternalStore } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import {
  readBotItemsNeedingOwner,
  readHostBots,
  subscribeToBotChanges
} from '@/lib/bot-catalog-snapshot'
import { callBotRpc } from '@/lib/bot-hosts'
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'

type LocalBot = Bot & { hostId: typeof LOCAL_EXECUTION_HOST_ID }

export type BotNeedsYouEntry = {
  bot: LocalBot
  items: readonly BotItem[]
}

function readLocalBotsWithNeedsYou(): readonly LocalBot[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: readHostBots('local') returns local bots.
  return readHostBots(LOCAL_EXECUTION_HOST_ID).filter(
    (bot) => (readBotItemsNeedingOwner(bot) ?? 0) > 0
  ) as LocalBot[]
}

const NO_BOTS: readonly LocalBot[] = []

/** Local bots that have unsnoozed needs-you items, for the "All" feed. Re-fetches when the bot catalog changes. */
export function useBotNeedsYouItems(): readonly BotNeedsYouEntry[] {
  const botsWithNeedsYou = useSyncExternalStore(
    subscribeToBotChanges,
    readLocalBotsWithNeedsYou,
    () => NO_BOTS
  )
  const [itemsByBotId, setItemsByBotId] = useState<ReadonlyMap<string, readonly BotItem[]>>(
    new Map()
  )

  useEffect(() => {
    if (botsWithNeedsYou.length === 0) {
      setItemsByBotId(new Map())
      return
    }
    let live = true
    void Promise.all(
      botsWithNeedsYou.map((bot) =>
        callBotRpc<{ items: readonly BotItem[] }>(bot, 'bots.items.owner.list', {
          botId: bot.id,
          needsYouOnly: true
        }).then((r) => [bot.id, r.items] as const)
      )
    )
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

  return botsWithNeedsYou.map((bot) => ({
    bot,
    items: itemsByBotId.get(bot.id) ?? []
  }))
}
