import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { InboxPage } from './InboxPage'
import { retryInboxEntries } from './inbox-entry-store'

const NO_CARDS: readonly { key: string }[] = []

/** The Inbox page when nothing could be read yet: an error with a retry, never an empty feed. */
export function InboxReadFailed(): React.JSX.Element {
  const t = useTranslate()
  return (
    <InboxPage
      page="feed"
      items={NO_CARDS}
      at={() => 0}
      render={() => <span />}
      empty={
        <span className="flex flex-col items-center gap-2">
          {t('inbox.readFailed', "Couldn't read your Inbox.")}
          <Button size="xs" variant="outline" onClick={retryInboxEntries}>
            {t('inbox.retry', 'Try again')}
          </Button>
        </span>
      }
    />
  )
}
