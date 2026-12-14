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
import type { FeedSource } from './all-owner-feed-items'
import type { InboxSourceCount } from './inbox-source-counts'
import { InboxFilterIcon } from './InboxFilterIcon'
import { InboxSourceFace } from './InboxSourceFace'
import { InboxSourceCountSlot } from './InboxSourceChips'
import { InboxSourceDeleteConfirm, InboxSourceTrashSlot } from './InboxSourceDeleteRow'

const keepOpen = (event: Event): void => event.preventDefault()

/** Each source's archived entries, and how to delete them. */
export type InboxSourceArchiveDelete = {
  idsOf: (sourceKey: string) => readonly string[]
  onDelete: (ids: readonly string[]) => void
}

/**
 * The menu's rows for a page: sources with something on it, checked, and every hidden source, so it can
 * be shown again, with what it has on the page. `page` counts this page; `sources` names every source.
 */
export function inboxFilterRows(
  page: readonly InboxSourceCount[],
  sources: readonly InboxSourceCount[],
  hidden: ReadonlySet<string>,
  absent: readonly FeedSource[]
): { shown: InboxSourceCount[]; hidden: InboxSourceCount[] } {
  const counts = new Map(page.map(({ source, count }) => [source.key, count]))
  return {
    shown: page.filter(({ source, count }) => count > 0 && !hidden.has(source.key)),
    hidden: [
      ...sources
        .filter(({ source }) => hidden.has(source.key))
        .map(({ source }) => ({ source, count: counts.get(source.key) ?? 0 })),
      ...absent.map((source) => ({ source, count: 0 }))
    ]
  }
}

// Alphabetical, so rows hold still while the feed reorders behind the open menu.
const byLabel = (rows: readonly InboxSourceCount[]): InboxSourceCount[] =>
  rows.toSorted((a, b) => a.source.label.localeCompare(b.source.label))

/** The Inbox's filter: the level sources group at, which of them show, and deleting a source's archive. */
export function InboxSourceFilterMenu({
  level,
  shown,
  hidden,
  onLevelChange,
  onSourceShownChange,
  archive
}: {
  level: InboxSourceLevel
  /** Sources shown, with what each has on the page. */
  shown: readonly InboxSourceCount[]
  /** Sources hidden, with what each has on the page. */
  hidden: readonly InboxSourceCount[]
  onLevelChange: (level: InboxSourceLevel) => void
  onSourceShownChange: (sourceKey: string, shown: boolean) => void
  archive: InboxSourceArchiveDelete
}): React.JSX.Element {
  const t = useTranslate()
  const levelLabels: Record<InboxSourceLevel, string> = {
    group: t('sessionQuestions.filter.group', 'Group'),
    project: t('sessionQuestions.filter.project', 'Project'),
    workspace: t('sessionQuestions.filter.workspace', 'Workspace'),
    agent: t('sessionQuestions.filter.agent', 'Agent')
  }
  const hiding = hidden.length > 0
  const label = hiding
    ? t('sessionQuestions.filter.labelHiding', 'Filter sources, some hidden')
    : t('sessionQuestions.filter.label', 'Filter sources')
  // Ids as the confirm opened: entries arriving meanwhile are not deleted unseen.
  const [confirm, setConfirm] = useState<{ key: string; ids: readonly string[] } | null>(null)
  const pendingOf = (key: string): readonly string[] => {
    const current = new Set(archive.idsOf(key))
    return confirm?.key === key ? confirm.ids.filter((id) => current.has(id)) : []
  }
  const row = ({ source, count }: InboxSourceCount, checked: boolean): React.JSX.Element => {
    const ids = archive.idsOf(source.key)
    const pending = pendingOf(source.key)
    if (pending.length > 0) {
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
    return (
      <DropdownMenuCheckboxItem
        key={source.key}
        className="group/row"
        checked={checked}
        onSelect={keepOpen}
        onCheckedChange={(next) => onSourceShownChange(source.key, next === true)}
        aria-keyshortcuts={ids.length > 0 ? 'Delete' : undefined}
        onKeyDown={(event) => {
          if (ids.length > 0 && ['Delete', 'Backspace'].includes(event.key)) {
            event.preventDefault()
            ask()
          }
        }}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <InboxSourceFace source={source} />
        </span>
        {ids.length > 0 ? (
          <InboxSourceTrashSlot
            source={source}
            count={count}
            deleteCount={ids.length}
            onAsk={ask}
          />
        ) : count > 0 ? (
          <InboxSourceCountSlot count={count} />
        ) : null}
      </DropdownMenuCheckboxItem>
    )
  }
  return (
    <DropdownMenu onOpenChange={() => setConfirm(null)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={label}
              className="relative size-6 shrink-0"
            >
              <InboxFilterIcon className="size-3" />
              {hiding ? (
                <span
                  aria-hidden
                  className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-foreground"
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
        {shown.length > 0 ? (
          byLabel(shown).map((entry) => row(entry, true))
        ) : hiding ? null : (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {t('sessionQuestions.filter.noSources', 'Nothing to filter yet.')}
          </p>
        )}
        {hiding ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('sessionQuestions.filter.hidden', 'Hidden')}</DropdownMenuLabel>
            {byLabel(hidden).map((entry) => row(entry, false))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
