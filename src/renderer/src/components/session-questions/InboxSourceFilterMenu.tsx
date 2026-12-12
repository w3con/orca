import { ListFilter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import {
  INBOX_SOURCE_LEVELS,
  type InboxSourceLevel
} from '../../../../shared/session-board/inbox-source-filter'
import type { FeedSource, InboxSourceCount } from './all-owner-feed-items'

const keepOpen = (event: Event): void => event.preventDefault()

/** The Inbox's filter: the level sources group at, then which of them show. */
export function InboxSourceFilterMenu({
  level,
  sources,
  hidden,
  absent,
  onLevelChange,
  onSourceShownChange
}: {
  level: InboxSourceLevel
  sources: readonly InboxSourceCount[]
  hidden: ReadonlySet<string>
  /** Hidden sources with nothing in the Inbox now, so they can be shown again. */
  absent: readonly FeedSource[]
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const levelLabels: Record<InboxSourceLevel, string> = {
    group: t('sessionQuestions.filter.group', 'Group'),
    project: t('sessionQuestions.filter.project', 'Project'),
    workspace: t('sessionQuestions.filter.workspace', 'Workspace'),
    agent: t('sessionQuestions.filter.agent', 'Agent')
  }
  const hiding = hidden.size > 0
  const label = hiding
    ? t('sessionQuestions.filter.labelHiding', 'Filter sources, some hidden')
    : t('sessionQuestions.filter.label', 'Filter sources')
  // Alphabetical, so rows hold still while the feed reorders behind the open menu.
  const rows = sources.toSorted((a, b) => a.source.label.localeCompare(b.source.label))
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={label} className="relative shrink-0">
              <ListFilter />
              {hiding ? (
                <span
                  aria-hidden
                  className="absolute right-1 top-1 size-1.5 rounded-full bg-foreground"
                />
              ) : null}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>{t('sessionQuestions.filter.groupBy', 'Group by')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={level}
          onValueChange={(value) => {
            const next = INBOX_SOURCE_LEVELS.find((known) => known === value)
            if (next) {
              onLevelChange(next)
            }
          }}
        >
          {INBOX_SOURCE_LEVELS.map((entry) => (
            <DropdownMenuRadioItem key={entry} value={entry} onSelect={keepOpen}>
              {levelLabels[entry]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('sessionQuestions.filter.show', 'Show')}</DropdownMenuLabel>
        {rows.length === 0 && absent.length > 0 ? null : rows.length > 0 ? (
          <div className="scrollbar-sleek max-h-60 overflow-y-auto">
            {rows.map(({ source, count }) => (
              <DropdownMenuCheckboxItem
                key={source.key}
                checked={!hidden.has(source.key)}
                onSelect={keepOpen}
                onCheckedChange={(checked) => onSourceShownChange(source.key, checked === true)}
              >
                <span className="min-w-0 flex-1 truncate">{source.label}</span>
                {count > 0 ? (
                  <span className="text-2xs tabular-nums text-muted-foreground">{count}</span>
                ) : null}
              </DropdownMenuCheckboxItem>
            ))}
          </div>
        ) : (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {t('sessionQuestions.filter.noSources', 'Nothing to filter yet.')}
          </p>
        )}
        {absent.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>
              {t('sessionQuestions.filter.absent', 'Hidden, not in the Inbox now')}
            </DropdownMenuLabel>
            {absent.map((source) => (
              <DropdownMenuCheckboxItem
                key={source.key}
                checked={false}
                onSelect={keepOpen}
                onCheckedChange={() => onSourceShownChange(source.key, true)}
              >
                <span className="min-w-0 flex-1 truncate">{source.label}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
