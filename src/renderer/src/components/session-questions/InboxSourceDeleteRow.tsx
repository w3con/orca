import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { FeedSource } from './all-owner-feed-items'

const stop = (event: React.SyntheticEvent): void => event.stopPropagation()
const NAME_MARK = '\u0000'

/**
 * A filter row's count slot that trades its count for a trash while the row is hovered or focused; the row
 * carries `group/row`. The trash only asks: the row turns into the confirm.
 */
export function InboxSourceTrashSlot({
  source,
  count,
  deleteCount,
  onAsk
}: {
  source: FeedSource
  /** What the row counts at rest, none when 0. */
  count: number
  /** The source's archived entries, the ones the trash deletes. */
  deleteCount: number
  onAsk: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('sessionQuestions.filter.deleteAll', 'Delete all {{count}}', {
    count: deleteCount,
    defaultValue_one: 'Delete {{count}}'
  })
  return (
    <span className="relative grid min-w-6 place-items-center">
      <span className="text-[11px] tabular-nums text-muted-foreground group-hover/row:opacity-0 group-focus/row:opacity-0">
        {count > 0 ? count : null}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            // The row's Delete key reaches it from the keyboard; the menu keeps Tab to itself.
            tabIndex={-1}
            aria-label={t(
              'sessionQuestions.filter.deleteAllFrom',
              'Delete all {{count}} from {{source}}',
              {
                count: deleteCount,
                source: source.label,
                defaultValue_one: 'Delete {{count}} from {{source}}'
              }
            )}
            onPointerDown={stop}
            onPointerUp={stop}
            onClick={(event) => {
              event.stopPropagation()
              onAsk()
            }}
            className="pointer-events-auto absolute inset-0 m-auto grid size-6 cursor-pointer place-items-center rounded-md text-muted-foreground opacity-0 group-hover/row:opacity-100 group-focus/row:opacity-100 hover:bg-destructive/15 hover:text-destructive"
          >
            <Trash2 className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4} className="max-w-56">
          <p className="font-medium">{label}</p>
          <p className="opacity-80">
            {t(
              'sessionQuestions.filter.deleteExplained',
              'Only the Inbox history is deleted. Agent chats and questions still waiting for you are not affected.'
            )}
          </p>
        </TooltipContent>
      </Tooltip>
    </span>
  )
}

/** The row a filter row turns into while its delete waits for a yes; Esc cancels through the menu. */
export function InboxSourceDeleteConfirm({
  source,
  count,
  onDelete,
  onCancel
}: {
  source: FeedSource
  count: number
  onDelete: () => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useTranslate()
  // Translated around a marker, so only the name between the halves truncates in any word order.
  const [before = '', after = ''] = t(
    'sessionQuestions.filter.deleteConfirm',
    'Delete {{count}} · {{source}}?',
    { count, source: NAME_MARK, defaultValue_one: 'Delete {{count}} · {{source}}?' }
  ).split(NAME_MARK)
  return (
    <div className="flex items-center gap-1.5 rounded-md bg-destructive/15 py-1 pr-1 pl-2.5 text-[13px] whitespace-nowrap text-destructive">
      <span className="flex min-w-0 flex-1" title={source.label}>
        <span className="shrink-0 whitespace-pre">{before}</span>
        <span className="min-w-0 truncate">{source.label}</span>
        <span className="shrink-0 whitespace-pre">{after}</span>
      </span>
      <Button variant="destructive" size="xs" className="flex-none" autoFocus onClick={onDelete}>
        {t('sessionQuestions.archiveDeleteConfirm', 'Delete')}
      </Button>
      <button
        type="button"
        onClick={onCancel}
        className="h-6 flex-none cursor-pointer rounded-md px-2 text-xs text-muted-foreground outline-none hover:bg-destructive/15 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t('sessionQuestions.archiveDeleteCancel', 'Cancel')}
      </button>
    </div>
  )
}
