// A bot needs-you card for the "All" feed: 0-or-1-decision questions answer inline; more decisions open in the bot's panel.
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { emitBotsChangedWindowEvent } from '@/lib/bots-changed-window-event'
import type { Bot } from '../../../../shared/bot-types'
import type { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type { BotItemQuestionShape } from '../../../../shared/bots/bot-item-ask'
import { BotAvatar } from '../bots/BotAvatar'
import { BotItemActivityCard } from '../bots/items/BotItemActivityCard'
import { BotItemMarkdown } from '../bots/items/BotItemMarkdown'
import { BotItemNeedsYouTag } from '../bots/items/BotItemNeedsYouTag'
import { BotItemQuestionLines } from '../bots/items/BotItemQuestionLines'
import { setBotItemsStatus } from '../bots/items/bot-item-bulk-writes'
import { openBotItem } from '../bots/items/bot-item-open'
import { commentOnBotItem } from '../bots/items/use-bot-items'
import { SessionBoardCloseButton } from './SessionBoardCloseButton'

type LocalBot = Bot & { hostId: typeof LOCAL_EXECUTION_HOST_ID }

function useBotItemShape(item: BotItem): BotItemQuestionShape | null {
  return useMemo(() => {
    const q = item.question
    if (!q) {
      return null
    }
    return { body: q.text, decisions: q.decisions ?? [] }
  }, [item.question])
}

/** Tracks whether this card's current question was answered or replaced, keyed by question eventId. */
function useSentState(item: BotItem): {
  sent: boolean
  replaced: boolean
  markSent: () => void
  markReplaced: () => void
} {
  const questionId = item.question?.eventId ?? null
  const [sentFor, setSentFor] = useState<string | null>(null)
  const [replacedFor, setReplacedFor] = useState<string | null>(null)
  return {
    sent: sentFor !== null && sentFor === questionId,
    replaced: replacedFor !== null && replacedFor === questionId,
    markSent: () => setSentFor(questionId),
    markReplaced: () => setReplacedFor(questionId)
  }
}

/** A bot needs-you item card for the owner's "All" feed. */
export function BotNeedsYouItemCard({
  bot,
  item
}: {
  bot: LocalBot
  item: BotItem
}): React.JSX.Element {
  const t = useTranslate()
  const shape = useBotItemShape(item)
  const { sent, replaced, markSent, markReplaced } = useSentState(item)
  const [draft, setDraft] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [canceling, setCanceling] = useState(false)

  const isSingle = shape !== null && shape.decisions.length <= 1 && !sent && !replaced
  const questionId = item.waitingAsk ?? item.question?.eventId

  const send = (text: string): void => {
    const words = text.trim()
    if (!words || sending) {
      return
    }
    setSending(true)
    setError(null)
    commentOnBotItem(bot, item.uid, words, [], undefined, questionId)
      .then(() => {
        markSent()
        setDraft(null)
        // The bot may ask again on the same item without changing its status.
        emitBotsChangedWindowEvent(bot.hostId, { botIds: [bot.id], kinds: ['items'] })
      })
      .catch((err: unknown) => {
        const isReplaced =
          typeof err === 'object' && err !== null && 'code' in err && err.code === 'item_changed'
        if (isReplaced) {
          markReplaced()
          // A newer question replaced this one: fetch it.
          emitBotsChangedWindowEvent(bot.hostId, { botIds: [bot.id], kinds: ['items'] })
          return
        }
        const msg = err instanceof Error ? err.message : String(err)
        setError(msg)
      })
      .finally(() => setSending(false))
  }

  // The bot's own Cancel: the item closes and the bot is told; the card leaves with the next read.
  const cancel = (): void => {
    setCanceling(true)
    setError(null)
    setBotItemsStatus(bot, [item.uid], 'canceled')
      .then(() => emitBotsChangedWindowEvent(bot.hostId, { botIds: [bot.id], kinds: ['items'] }))
      .catch((err: unknown) => {
        setCanceling(false)
        setError(err instanceof Error ? err.message : String(err))
      })
  }

  return (
    <BotItemActivityCard
      role="article"
      aria-label={item.title}
      avatar={<BotAvatar bot={bot} className="size-5 rounded text-2xs" />}
      name={bot.name}
      tag={<BotItemNeedsYouTag />}
      at={item.lastActivityAt}
      action={
        <SessionBoardCloseButton
          label={t('sessionQuestions.botItem.cancelUnanswered', 'Cancel without answering')}
          disabled={canceling || sending}
          onClose={cancel}
        />
      }
    >
      {replaced ? (
        <p className="text-xs text-muted-foreground">
          {t('bots.items.ask.replaced', 'The agent asked a new question. Read it, then reply.')}
        </p>
      ) : sent ? (
        <p className="text-xs text-muted-foreground">
          {t('sessionQuestions.botItem.answerSent', 'Answer sent')}
        </p>
      ) : isSingle ? (
        <>
          {shape.body.trim() ? (
            <BotItemMarkdown
              text={shape.body}
              className="text-muted-foreground [&_*]:text-muted-foreground [&_ol]:pl-4 [&_ul]:pl-4"
            />
          ) : null}
          <fieldset disabled={sending} className="min-w-0">
            <BotItemQuestionLines
              shape={shape}
              askId={item.question?.eventId ?? item.uid}
              waiting
              actions={{
                send,
                edit: setDraft,
                type: (words) => setDraft(words ?? ''),
                restore: () => false
              }}
            />
            {draft !== null ? (
              <div className="mt-2 flex flex-col gap-2">
                <Textarea
                  autoFocus
                  value={draft}
                  aria-label={t('sessionQuestions.answerLabel', 'Your answer')}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !isImeOwnedKeyboardEvent(event)
                    ) {
                      event.preventDefault()
                      send(draft)
                    }
                  }}
                />
                <Button
                  size="sm"
                  className="self-end"
                  disabled={!draft.trim()}
                  onClick={() => send(draft)}
                >
                  {t('sessionQuestions.send', 'Send')}
                </Button>
              </div>
            ) : null}
          </fieldset>
        </>
      ) : (
        <>
          {item.question?.text ? (
            <BotItemMarkdown
              text={item.question.text}
              className="text-muted-foreground [&_*]:text-muted-foreground [&_ol]:pl-4 [&_ul]:pl-4"
            />
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => openBotItem(bot, item.uid)}
          >
            {t('sessionQuestions.botItem.openInBot', 'Open in bot')}
          </Button>
        </>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </BotItemActivityCard>
  )
}
