import { useCallback } from 'react'
import { CheckCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { FeedItem } from './all-owner-feed-items'
import { markNotesRead, useOwnerAction } from './session-board-owner-calls'

/** Reading every unread note the feed shows: their ids, and the run with its refusal kept to show inline. */
export function useInboxMarkAllRead(
  shown: readonly FeedItem[],
  target: RuntimeClientTarget,
  onSettled: (entry: SessionBoardEntry) => void
): { ids: readonly string[]; running: boolean; error: string | null; run: () => void } {
  const settleAll = useCallback(
    (notes: readonly SessionBoardEntry[]) => notes.forEach(onSettled),
    [onSettled]
  )
  const { doing, error, run } = useOwnerAction<'readAll', readonly SessionBoardEntry[]>(settleAll)
  const ids = shown.flatMap((item) =>
    item.kind === 'board' && item.entry.kind === 'note' && item.entry.state === 'open'
      ? [item.entry.id]
      : []
  )
  return {
    ids,
    running: doing !== null,
    error,
    // The ids as clicked: a note arriving meanwhile is not read unseen.
    run: () => run('readAll', () => markNotesRead(target, ids))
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
