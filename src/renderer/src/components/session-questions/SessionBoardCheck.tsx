import { useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/** The checkbox that moves a card to the archive: checked while the move runs, unchecked again if it fails. */
export function SessionBoardCheck({
  label,
  checked,
  disabled,
  onCheck
}: {
  label: string
  checked: boolean
  disabled: boolean
  onCheck: () => void
}): React.JSX.Element {
  const id = useId()
  return (
    <div className="mt-2.5 flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(checked) => checked === true && onCheck()}
      />
      <Label variant="settings" htmlFor={id} className="cursor-pointer">
        {label}
      </Label>
    </div>
  )
}
