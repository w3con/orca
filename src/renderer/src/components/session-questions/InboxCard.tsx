// Every Inbox card's one layout: a meta row (kind, source, tag, time, action), the title on its own line,
// then the body, all from the same left edge and one gap apart.
import { forwardRef, useMemo } from 'react'
import { cn } from '@/lib/class-names'
import { inboxDisplayText } from '../../../../shared/session-board/inbox-plain-text'
import {
  BOT_ITEM_ACTIVITY_CARD_BACKING,
  botItemActivityCardSurface
} from '../bots/items/BotItemActivityCard'
import { BotItemMarkdown } from '../bots/items/BotItemMarkdown'
import { NativeChatMessageTimestamp } from '../native-chat/messages/rows/NativeChatMessageTimestamp'
import { InboxFileLinks } from './InboxFileLinks'

/** A card's line of text outside Markdown: the body's size, wrapping any long word. */
export const INBOX_CARD_LINE = 'text-[13px] leading-[19px] [overflow-wrap:anywhere]'

// Lists keep their bullets at the body's left edge, the same indent on every card.
const INBOX_BODY = '[&_ol]:ms-[1.15em] [&_ul]:ms-[1.15em]'

/** A card's body text: Markdown as sent, plain text drawn as a lead line and bullets. */
export function InboxMarkdown({ text }: { text: string }): React.JSX.Element {
  const shown = useMemo(() => inboxDisplayText(text), [text])
  return <BotItemMarkdown text={shown} className={INBOX_BODY} />
}

/** "Workspace · branch": the place bright, what tells it apart muted. */
function SourceLabel({ source }: { source: string }): React.JSX.Element {
  const cut = source.indexOf(' · ')
  return (
    <span title={source} className="min-w-0 truncate text-[13px] leading-5">
      <span className="font-medium text-foreground">
        {cut === -1 ? source : source.slice(0, cut)}
      </span>
      {cut === -1 ? null : source.slice(cut)}
    </span>
  )
}

type InboxCardProps = {
  /** The 20 px kind tile or bot avatar, on the list's rail. */
  avatar: React.ReactNode
  source: string
  /** After the source, e.g. Needs you. */
  tag?: React.ReactNode
  /** The time the feed orders the card by. */
  at: number
  /** At the far right, e.g. a close or delete button. */
  action?: React.ReactNode
  title?: string
  quiet?: boolean
  /** The workspace whose files the body's paths open in. */
  workspaceId: string | null
  children?: React.ReactNode
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'children' | 'title'>

export const InboxCard = forwardRef<HTMLDivElement, InboxCardProps>(function InboxCard(
  {
    avatar,
    source,
    tag,
    at,
    action,
    title,
    quiet = false,
    workspaceId,
    children,
    className,
    ...surface
  },
  ref
) {
  return (
    <div className={BOT_ITEM_ACTIVITY_CARD_BACKING}>
      <div
        ref={ref}
        {...surface}
        className={cn(botItemActivityCardSurface(quiet), 'flex flex-col gap-2.5', className)}
      >
        <div className="flex h-5 min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="flex shrink-0">{avatar}</span>
          <SourceLabel source={source} />
          {tag}
          <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
            <NativeChatMessageTimestamp
              timestamp={at}
              timeOnly
              className="text-2xs leading-5 text-muted-foreground"
            />
            {action}
          </div>
        </div>
        {title ? (
          <p className={cn(INBOX_CARD_LINE, 'font-semibold text-foreground')}>{title}</p>
        ) : null}
        <InboxFileLinks workspaceId={workspaceId}>{children}</InboxFileLinks>
      </div>
    </div>
  )
})
