import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { InboxPageHeader } from './InboxPageHeader'
import { retryInboxEntries } from './inbox-entry-store'

/** The Inbox page when nothing could be read yet: an error with a retry, never an empty feed. */
export function InboxReadFailed(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxPageHeader page="feed" actions={null} />
      <div className="flex flex-col items-center gap-2 px-2 py-3 text-center text-xs text-muted-foreground">
        {t('inbox.readFailed', "Couldn't read your Inbox.")}
        <Button size="xs" variant="outline" onClick={retryInboxEntries}>
          {t('inbox.retry', 'Try again')}
        </Button>
      </div>
    </div>
  )
}
