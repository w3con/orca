import { useState } from 'react'
import { CheckCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { InboxEntryFeedItem, FeedItem } from './all-owner-feed-items'

/** Reading every unread note the feed shows: their count, and the run with the host's refusal kept to
 *  show inline while those notes still wait. */
export function useInboxMarkAllRead(
  shown: readonly FeedItem[],
  readNotes: (notes: readonly InboxEntryFeedItem[]) => Promise<void>
): { count: number; running: boolean; error: string | null; run: () => void } {
  const [running, setRunning] = useState(false)
  const [failure, setFailure] = useState<{ text: string; keys: ReadonlySet<string> } | null>(null)
  const unread = shown.filter(
    (item): item is InboxEntryFeedItem =>
      item.kind === 'entry' && item.entry.kind === 'note' && item.entry.state === 'open'
  )
  const error = failure && unread.some((item) => failure.keys.has(item.key)) ? failure.text : null
  const run = (): void => {
    if (running) {
      return
    }
    // The notes as clicked: one arriving meanwhile is not read unseen.
    const clicked = unread
    setRunning(true)
    setFailure(null)
    void readNotes(clicked)
      .catch((refused: unknown) =>
        setFailure({
          text: refused instanceof Error ? refused.message : String(refused),
          keys: new Set(clicked.map((item) => item.key))
        })
      )
      .finally(() => setRunning(false))
  }
  return { count: unread.length, running, error, run }
}

export function InboxMarkAllReadButton({
  count,
  disabled,
  onMark
}: {
  count: number
  disabled: boolean
  onMark: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('inbox.markAllRead', 'Mark {{count}} notes read', {
    count,
    defaultValue_one: 'Mark {{count}} note read'
  })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className="size-6 shrink-0"
          disabled={disabled}
          onClick={onMark}
        >
          <CheckCheck className="size-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
