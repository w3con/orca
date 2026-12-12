import { BotAvatar } from '../bots/BotAvatar'
import type { FeedSource } from './all-owner-feed-items'

/** A source's name, led by its bot's avatar when a bot is the source. */
export function InboxSourceFace({ source }: { source: FeedSource }): React.JSX.Element {
  return (
    <>
      {source.bot ? (
        <BotAvatar bot={source.bot} className="size-3.5 shrink-0 rounded-full text-[8px]" />
      ) : null}
      <span className="min-w-0 truncate">{source.label}</span>
    </>
  )
}
