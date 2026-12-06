import { MessageCircleQuestion, StickyNote } from 'lucide-react'
import type { SessionBoardKind } from '../../../../shared/session-board/session-board-entry'
import { BotAvatarTile } from '../bots/BotAvatar'

/** The card's 20 px slot: a tile with the glyph of what it is, since no one is pictured as its author. */
export function SessionBoardAvatar({ kind }: { kind: SessionBoardKind }): React.JSX.Element {
  const Glyph = kind === 'question' ? MessageCircleQuestion : StickyNote
  return (
    <BotAvatarTile
      src={null}
      fallback={<Glyph className="size-3 text-muted-foreground" />}
      className="size-5 rounded"
    />
  )
}
