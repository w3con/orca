import { useState } from 'react'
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
import { InboxFilterIcon } from './InboxFilterIcon'
import { InboxSourceFace } from './InboxSourceFace'
import { InboxSourceCountSlot } from './InboxSourceChips'
import { InboxSourceDeleteConfirm, InboxSourceTrashSlot } from './InboxSourceDeleteRow'

const keepOpen = (event: Event): void => event.preventDefault()

/** On the archive page: each source's archived entries, and how to delete them. */
export type InboxSourceArchiveDelete = {
  idsOf: (sourceKey: string) => readonly string[]
  onDelete: (ids: readonly string[]) => void
}

/** The Inbox's filter: the level sources group at, then which of them show. */
export function InboxSourceFilterMenu({
  level,
  sources,
  hidden,
  absent,
  onLevelChange,
  onSourceShownChange,
  archive
}: {
  level: InboxSourceLevel
  sources: readonly InboxSourceCount[]
  hidden: ReadonlySet<string>
  /** Hidden sources with nothing in the Inbox now, so they can be shown again. */
  absent: readonly FeedSource[]
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
  /** Rows count the archive instead, and each can delete its source's. */
  archive?: InboxSourceArchiveDelete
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
  // Ids as the confirm opened: entries arriving meanwhile are not deleted unseen.
  const [confirm, setConfirm] = useState<{ key: string; ids: readonly string[] } | null>(null)
  const pendingOf = (key: string): readonly string[] => {
    const current = new Set(archive?.idsOf(key))
    return confirm?.key === key ? confirm.ids.filter((id) => current.has(id)) : []
  }
  return (
    <DropdownMenu onOpenChange={() => setConfirm(null)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={label} className="relative shrink-0">
              <InboxFilterIcon />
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
      <DropdownMenuContent
        align="end"
        className="w-75"
        onEscapeKeyDown={(event) => {
          if (confirm) {
            event.preventDefault()
            setConfirm(null)
          }
        }}
      >
        <DropdownMenuLabel>{t('sessionQuestions.filter.groupBy', 'Group by')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={level}
          onValueChange={(value) => {
            const next = INBOX_SOURCE_LEVELS.find((known) => known === value)
            if (next) {
              setConfirm(null)
              onLevelChange(next)
            }
          }}
        >
          {INBOX_SOURCE_LEVELS.map((entry) => (
            <DropdownMenuRadioItem key={entry} value={entry} onSelect={keepOpen} fillChecked>
              {levelLabels[entry]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('sessionQuestions.filter.show', 'Show')}</DropdownMenuLabel>
        {rows.length === 0 && absent.length > 0 ? null : rows.length > 0 ? (
          rows.map(({ source, count }) => {
            const ids = archive?.idsOf(source.key) ?? []
            const pending = pendingOf(source.key)
            if (archive && pending.length > 0) {
              return (
                <InboxSourceDeleteConfirm
                  key={source.key}
                  source={source}
                  count={pending.length}
                  onDelete={() => {
                    setConfirm(null)
                    archive.onDelete(pending)
                  }}
                  onCancel={() => setConfirm(null)}
                />
              )
            }
            const ask = (): void => setConfirm({ key: source.key, ids })
            const shownCount = archive ? ids.length : count
            return (
              <DropdownMenuCheckboxItem
                key={source.key}
                className="group/row"
                checked={!hidden.has(source.key)}
                onSelect={keepOpen}
                onCheckedChange={(checked) => onSourceShownChange(source.key, checked === true)}
                aria-keyshortcuts={archive && ids.length > 0 ? 'Delete' : undefined}
                onKeyDown={(event) => {
                  if (archive && ids.length > 0 && ['Delete', 'Backspace'].includes(event.key)) {
                    event.preventDefault()
                    ask()
                  }
                }}
              >
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <InboxSourceFace source={source} />
                </span>
                {archive && ids.length > 0 ? (
                  <InboxSourceTrashSlot source={source} count={ids.length} onAsk={ask} />
                ) : shownCount > 0 ? (
                  <InboxSourceCountSlot count={shownCount} />
                ) : null}
              </DropdownMenuCheckboxItem>
            )
          })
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
