// A bot needs-you card for the "All" feed: 0-or-1-decision questions answer inline; more decisions open in the bot's panel.
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { emitBotsChangedWindowEvent } from '@/lib/bots-changed-window-event'
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type { BotItemQuestionShape } from '../../../../shared/bots/bot-item-ask'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { BotAvatar } from '../bots/BotAvatar'
import { BotItemNeedsYouTag } from '../bots/items/BotItemNeedsYouTag'
import { BotItemQuestionLines } from '../bots/items/BotItemQuestionLines'
import { setBotItemsStatus } from '../bots/items/bot-item-bulk-writes'
import { openBotItem } from '../bots/items/bot-item-open'
import { commentOnBotItem } from '../bots/items/use-bot-items'
import { INBOX_CARD_REPLIES, InboxCard, InboxMarkdown } from './InboxCard'
import { SessionBoardCloseButton } from './SessionBoardCloseButton'

function useBotItemShape(item: BotItem): BotItemQuestionShape | null {
  return useMemo(() => {
    const q = item.question
    if (!q) {
      return null
    }
    // The card draws the text itself, above the replies.
    return { body: '', decisions: q.decisions ?? [] }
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
  item,
  at
}: {
  /** As listed, so carrying the host that runs it. */
  bot: Bot
  item: BotItem
  /** The time the feed orders the item by. */
  at: number
}): React.JSX.Element {
  const t = useTranslate()
  const shape = useBotItemShape(item)
  const { sent, replaced, markSent, markReplaced } = useSentState(item)
  const [draft, setDraft] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Held for this read of the item: a reload that still lists it lets the owner try again.
  const [cancelingFor, setCancelingFor] = useState<BotItem | null>(null)
  const canceling = cancelingFor === item

  const isSingle = shape !== null && shape.decisions.length <= 1 && !sent && !replaced
  const questionText = item.question?.text.trim() ? item.question.text : null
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
    setCancelingFor(item)
    setError(null)
    setBotItemsStatus(bot, [item.uid], 'canceled')
      .then(() => emitBotsChangedWindowEvent(bot.hostId, { botIds: [bot.id], kinds: ['items'] }))
      .catch((err: unknown) => {
        setCancelingFor(null)
        setError(err instanceof Error ? err.message : String(err))
      })
  }

  return (
    <InboxCard
      role="article"
      aria-label={item.title}
      avatar={<BotAvatar bot={bot} className="size-5 rounded text-2xs" />}
      source={bot.name}
      tag={<BotItemNeedsYouTag />}
      at={at}
      title={item.title}
      workspaceId={folderWorkspaceKey(bot.folderWorkspaceId)}
      hostId={bot.hostId}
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
          {questionText ? <InboxMarkdown text={questionText} /> : null}
          <fieldset disabled={sending} className={INBOX_CARD_REPLIES}>
            <BotItemQuestionLines
              shape={shape}
              askId={item.question?.eventId ?? item.uid}
              waiting
              shownTitle={item.title}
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
                  size="xs"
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
          {questionText ? <InboxMarkdown text={questionText} /> : null}
          <Button
            variant="outline"
            size="xs"
            className="self-start"
            onClick={() => openBotItem(bot, item.uid)}
          >
            {t('sessionQuestions.botItem.openInBot', 'Open in bot')}
          </Button>
        </>
      )}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </InboxCard>
  )
}
