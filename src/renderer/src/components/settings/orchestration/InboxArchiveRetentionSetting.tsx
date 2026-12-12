import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  SESSION_BOARD_RETENTION_DAY_CHOICES,
  sessionBoardRetentionDays
} from '../../../../../shared/session-board/session-board-entry'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import {
  getInboxArchiveRetentionDescription,
  getInboxArchiveRetentionTitle
} from './inbox-archive-retention-copy'

const NEVER = 'never'

/** This computer's Inbox: how long its archive keeps questions and notes. */
export function InboxArchiveRetentionSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  const days = sessionBoardRetentionDays(settings.inboxArchiveRetentionDays)
  const title = getInboxArchiveRetentionTitle(t)
  return (
    <SettingsRow
      label={title}
      description={getInboxArchiveRetentionDescription(t)}
      setting="inboxArchiveRetentionDays"
      control={
        <Select
          value={days === null ? NEVER : String(days)}
          onValueChange={(value) =>
            void updateSettings({
              inboxArchiveRetentionDays: value === NEVER ? null : Number(value)
            })
          }
        >
          <SelectTrigger size="sm" className="w-36" aria-label={title}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SESSION_BOARD_RETENTION_DAY_CHOICES.map((choice) => (
              <SelectItem key={choice} value={String(choice)}>
                {t(
                  'components.settings.orchestration.inboxArchiveRetentionDays',
                  '{{count}} days',
                  {
                    count: choice,
                    defaultValue_one: '{{count}} day'
                  }
                )}
              </SelectItem>
            ))}
            <SelectItem value={NEVER}>
              {t('components.settings.orchestration.inboxArchiveRetentionNever', 'Never')}
            </SelectItem>
          </SelectContent>
        </Select>
      }
    />
  )
}
