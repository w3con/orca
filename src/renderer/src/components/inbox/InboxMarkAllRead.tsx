import { useState } from 'react'
import { CheckCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { InboxEntryFeedItem, FeedItem } from './all-owner-feed-items'

/** Hosts that refused to read their notes, and their refusals as one text; null when every host read them. */
export type InboxNotesReadFailure = { text: string; hostIds: ReadonlySet<ExecutionHostId> } | null

/** Reading every unread note the feed shows, on each host that holds one: their count, and the run with any
 *  host's refusal kept to show inline while that host's notes still wait (the other hosts' are read all the same). */
export function useInboxMarkAllRead(
  shown: readonly FeedItem[],
  readNotes: (notes: readonly InboxEntryFeedItem[]) => Promise<InboxNotesReadFailure>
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
      .then((refused) => {
        if (refused) {
          setFailure({
            text: refused.text,
            keys: new Set(
              clicked
                .filter((item) => refused.hostIds.has(item.host.hostId))
                .map((item) => item.key)
            )
          })
        }
      })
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
