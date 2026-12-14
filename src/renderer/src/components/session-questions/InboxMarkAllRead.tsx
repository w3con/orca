import { CheckCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { BoardFeedItem, FeedItem } from './all-owner-feed-items'
import {
  boardHostFailureText,
  groupByBoardHost,
  markNotesRead,
  onEachBoardHost,
  useOwnerAction
} from './session-board-owner-calls'

const settledNothing = (): void => {}

/** Reading every unread note the feed shows, on each host that holds one: their count, and the run with any
 *  host's refusal kept to show inline (the other hosts' notes are read all the same). */
export function useInboxMarkAllRead(
  shown: readonly FeedItem[],
  onSettled: (hostId: ExecutionHostId, entry: SessionBoardEntry) => void
): { count: number; running: boolean; error: string | null; run: () => void } {
  const { doing, error, run } = useOwnerAction<'readAll', void>(settledNothing)
  const unread = shown.filter(
    (item): item is BoardFeedItem =>
      item.kind === 'board' && item.entry.kind === 'note' && item.entry.state === 'open'
  )
  return {
    count: unread.length,
    running: doing !== null,
    error,
    // The notes as clicked: one arriving meanwhile is not read unseen.
    run: () =>
      run('readAll', async () => {
        const { done, failed } = await onEachBoardHost(groupByBoardHost(unread), markNotesRead)
        done.forEach(({ host, value }) => value.forEach((note) => onSettled(host.hostId, note)))
        if (failed.length > 0) {
          throw new Error(boardHostFailureText(failed))
        }
      })
  }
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
  const label = t('sessionQuestions.markAllRead', 'Mark {{count}} notes read', {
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
