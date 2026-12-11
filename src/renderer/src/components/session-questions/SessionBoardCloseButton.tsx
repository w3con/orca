import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** A question card's close cross, top right: closes it without an answer. */
export function SessionBoardCloseButton({
  label,
  disabled,
  onClose
}: {
  label: string
  disabled: boolean
  onClose: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          className="-my-0.5 -mr-1.5 shrink-0"
          aria-label={label}
          disabled={disabled}
          onClick={onClose}
        >
          <X />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
