import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { InboxSourceCount } from './inbox-source-counts'
import { InboxSourceFace } from './InboxSourceFace'

// Source keys carry a prefix, so this never names a source.
const ALL = 'all'

/** The chip picked, or null for All; a pick whose chip is gone is dropped, so it can't narrow again later. */
export function useSelectedSource(
  chips: readonly InboxSourceCount[]
): [string | null, (key: string | null) => void] {
  const [selected, setSelected] = useState<string | null>(null)
  const valid = chips.some(({ source }) => source.key === selected)
  if (selected !== null && !valid) {
    setSelected(null)
  }
  return [valid ? selected : null, setSelected]
}

function updateScrollFade(row: HTMLElement): void {
  row.toggleAttribute('data-fade-start', row.scrollLeft > 1)
  row.toggleAttribute('data-fade-end', row.scrollLeft + row.clientWidth + 1 < row.scrollWidth)
}

/** Fades the strip's edges that hide chips, as the row or its strip (chips coming, going, renamed) resizes. */
function followScrollFade(row: HTMLDivElement | null): (() => void) | undefined {
  if (!row) {
    return undefined
  }
  updateScrollFade(row)
  const observer = new ResizeObserver(() => updateScrollFade(row))
  observer.observe(row)
  if (row.firstElementChild) {
    observer.observe(row.firstElementChild)
  }
  return () => observer.disconnect()
}

/** A filter menu row's count, in a slot as wide as a row's trash so counts line up. */
export function InboxSourceCountSlot({ count }: { count: number }): React.JSX.Element {
  return (
    <span className="min-w-6 text-center text-2xs tabular-nums text-muted-foreground">{count}</span>
  )
}

function ChipCount({ count }: { count: number }): React.JSX.Element {
  return (
    <span className="text-2xs leading-none font-normal tabular-nums text-muted-foreground">
      {count}
    </span>
  )
}

/** All, then one chip per source with something in it, joined in one strip that scrolls sideways; none while the page is empty. */
export function InboxSourceChips({
  chips,
  total,
  selected,
  onSelect
}: {
  chips: readonly InboxSourceCount[]
  total: number
  selected: string | null
  onSelect: (key: string | null) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (chips.length === 0) {
    return null
  }
  return (
    <div
      ref={followScrollFade}
      onScroll={(event) => updateScrollFade(event.currentTarget)}
      className="min-w-0 overflow-x-auto scrollbar-none mask-[linear-gradient(to_right,transparent,black_var(--fade-start,0px),black_calc(100%_-_var(--fade-end,0px)),transparent)] data-fade-start:[--fade-start:16px] data-fade-end:[--fade-end:72px]"
    >
      {/* Room after the last chip, so it can scroll clear of the fade. */}
      <div className="w-max pr-14">
        <ToggleGroup
          type="single"
          value={selected ?? ALL}
          // Clicking the selected chip again keeps it selected.
          onValueChange={(value) => value && onSelect(value === ALL ? null : value)}
          variant="filter-pill"
          aria-label={t('sessionQuestions.sources', 'Sources')}
        >
          <ToggleGroupItem value={ALL}>
            {t('sessionQuestions.allSources', 'All')}
            <ChipCount count={total} />
          </ToggleGroupItem>
          {chips.map(({ source, count }) => (
            <ToggleGroupItem key={source.key} value={source.key} className="max-w-56">
              <InboxSourceFace source={source} />
              <ChipCount count={count} />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  )
}
