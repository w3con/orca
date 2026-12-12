import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Badge } from '@/components/ui/badge'
import type { InboxSourceCount } from './all-owner-feed-items'

// Source keys carry a prefix, so this never names a source.
const ALL = 'all'

/** The chip picked, or null for All; a pick whose chip is gone is dropped, so it can't narrow again later. */
export function useSelectedSource(
  chips: readonly InboxSourceCount[]
): [string | null, (key: string | null) => void] {
  const [selected, setSelected] = useState<string | null>(null)
  const valid = chips.length > 1 && chips.some(({ source }) => source.key === selected)
  if (selected !== null && !valid) {
    setSelected(null)
  }
  return [valid ? selected : null, setSelected]
}

/** One chip per source with something in it, after All; none while there is one source or none. */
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
  if (chips.length < 2) {
    return null
  }
  return (
    <ToggleGroup
      type="single"
      value={selected ?? ALL}
      // Clicking the selected chip again keeps it selected.
      onValueChange={(value) => value && onSelect(value === ALL ? null : value)}
      variant="filter-pill"
    >
      <ToggleGroupItem value={ALL}>
        {t('sessionQuestions.allSources', 'All')}
        <Badge variant="compactMuted" className="ml-1">
          {total}
        </Badge>
      </ToggleGroupItem>
      {chips.map(({ source, count }) => (
        <ToggleGroupItem key={source.key} value={source.key} className="max-w-full">
          <span className="min-w-0 truncate">{source.label}</span>
          <Badge variant="compactMuted" className="ml-1">
            {count}
          </Badge>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
