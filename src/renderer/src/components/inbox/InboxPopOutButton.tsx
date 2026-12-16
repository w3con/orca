import { SquareArrowOutUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

/** The Inbox header's control for moving the Inbox into its own window, e.g. onto a second monitor. */
export function InboxPopOutButton({ onPopOut }: { onPopOut: () => void }): React.JSX.Element {
  const t = useTranslate()
  const label = t('inbox.popOut', 'Open the Inbox in its own window')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className="size-6 shrink-0"
          onClick={onPopOut}
        >
          <SquareArrowOutUpRight className="size-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
