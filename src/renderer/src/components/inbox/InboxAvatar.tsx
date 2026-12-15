import { MessageCircleQuestion, StickyNote } from 'lucide-react'
import type { OwnerInboxKind } from '../../../../shared/owner-inbox/owner-inbox-entry'
import { BotAvatarTile } from '../bots/BotAvatar'

/** The card's 20 px slot: a tile with the glyph of what it is, since no one is pictured as its author. */
export function InboxAvatar({ kind }: { kind: OwnerInboxKind }): React.JSX.Element {
  const Glyph = kind === 'question' ? MessageCircleQuestion : StickyNote
  return (
    <BotAvatarTile
      src={null}
      fallback={<Glyph className="size-3 text-muted-foreground" />}
      className="size-5 rounded"
    />
  )
}
