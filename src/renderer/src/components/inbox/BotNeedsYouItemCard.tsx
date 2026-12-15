// A bot needs-you card for the "All" feed: 0-or-1-decision questions answer inline; more decisions open in the bot's panel.
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/bot-items'
import type { OwnerInboxChat } from '../../../../shared/owner-inbox/owner-inbox-entry'
import type { BotItemQuestionShape } from '../../../../shared/bots/bot-item-ask'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { BotAvatar } from '../bots/BotAvatar'
import { BotItemNeedsYouTag } from '../bots/items/BotItemNeedsYouTag'
import { BotItemQuestionLines } from '../bots/items/BotItemQuestionLines'
import { botItemOtherDraftsScope } from '../bots/items/bot-item-other-drafts'
import { openBotItem } from '../bots/items/bot-item-open'
import { inboxModelLabel } from './inbox-model-label'
import { INBOX_CARD_REPLIES, InboxCard, InboxMarkdown } from './InboxCard'
import { InboxAnswerField } from './InboxAnswerField'
import { InboxCloseButton } from './InboxCloseButton'
import { useOwnerAction } from './use-owner-action'

/** The host refused an answer because a newer question replaced the one answered. */
export function isBotItemReplacedError(failure: unknown): boolean {
  return (
    typeof failure === 'object' &&
    failure !== null &&
    'code' in failure &&
    failure.code === 'item_changed'
  )
}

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
  chat,
  at,
  onAnswer,
  onCancel
}: {
  /** As listed, so carrying the host that runs it. */
  bot: Bot
  item: BotItem
  /** The chat that raised it, as its host names it; null when it doesn't. */
  chat: Pick<OwnerInboxChat, 'agent' | 'model'> | null
  /** The time the feed orders the item by. */
  at: number
  /** Answers the item's question; refused with `isBotItemReplacedError` when a newer one replaced it. */
  onAnswer: (text: string) => Promise<unknown>
  /** The bot's own Cancel: the item closes and the bot is told; the card leaves with the next read. */
  onCancel: () => Promise<unknown>
}): React.JSX.Element {
  const t = useTranslate()
  const shape = useBotItemShape(item)
  const { sent, replaced, markSent, markReplaced } = useSentState(item)
  const [draft, setDraft] = useState<string | null>(null)
  const { doing, error, run } = useOwnerAction<'answer' | 'cancel'>()
  // Held for this read of the item: a reload that still lists it lets the owner try again.
  const [canceledFor, setCanceledFor] = useState<BotItem | null>(null)

  const isSingle = shape !== null && shape.decisions.length <= 1 && !sent && !replaced
  const questionText = item.question?.text.trim() ? item.question.text : null

  const send = (text: string): void => {
    const words = text.trim()
    if (!words || doing !== null) {
      return
    }
    run('answer', () =>
      onAnswer(words).then(
        () => {
          markSent()
          setDraft(null)
        },
        (failure: unknown) => {
          if (!isBotItemReplacedError(failure)) {
            throw failure
          }
          markReplaced()
        }
      )
    )
  }

  const cancel = (): void => run('cancel', () => onCancel().then(() => setCanceledFor(item)))

  return (
    <InboxCard
      role="article"
      aria-label={item.title}
      avatar={<BotAvatar bot={bot} className="size-5 rounded text-2xs" />}
      source={bot.name}
      model={inboxModelLabel(chat ?? {})}
      tag={<BotItemNeedsYouTag />}
      at={at}
      title={item.title}
      workspaceId={folderWorkspaceKey(bot.folderWorkspaceId)}
      hostId={bot.hostId}
      action={
        <InboxCloseButton
          label={t('inbox.botItem.cancelUnanswered', 'Cancel without answering')}
          disabled={doing !== null || canceledFor === item}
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
          {t('inbox.botItem.answerSent', 'Answer sent')}
        </p>
      ) : isSingle ? (
        <>
          {questionText ? <InboxMarkdown text={questionText} /> : null}
          <fieldset disabled={doing !== null} className={INBOX_CARD_REPLIES}>
            <BotItemQuestionLines
              shape={shape}
              askId={item.question?.eventId ?? item.uid}
              waiting
              shownTitle={item.title}
              actions={{
                send,
                edit: setDraft,
                type: (words) => setDraft(words ?? ''),
                restore: () => false,
                otherDraftsScope: (askId) =>
                  botItemOtherDraftsScope({ hostId: bot.hostId, id: bot.id }, item.uid, askId)
              }}
            />
            {draft !== null ? (
              <InboxAnswerField value={draft} onChange={setDraft} onSend={send} />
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
            {t('inbox.botItem.openInBot', 'Open in bot')}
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
