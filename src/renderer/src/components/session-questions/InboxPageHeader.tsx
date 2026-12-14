import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

function CurrentPage({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <h2 aria-current="page" className="truncate px-2 text-sm font-medium text-foreground">
      {children}
    </h2>
  )
}

/** The Inbox's two pages as tabs of one header: Inbox, then Archive, the open one bright; the actions at the right. */
export function InboxPageHeader({
  page,
  archiveCount,
  onOpenArchive,
  onBack,
  children
}: {
  page: 'feed' | 'archive'
  /** The archive count shown beside Archive on the feed, such as "12" or "200+"; hidden when empty. */
  archiveCount?: string
  onOpenArchive?: () => void
  onBack?: () => void
  /** The page's actions, the filter last. */
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const archive = t('sessionQuestions.archive', 'Archive')
  return (
    <div className="flex items-center gap-1">
      {page === 'feed' ? (
        <CurrentPage>{t('sessionQuestions.tab', 'Inbox')}</CurrentPage>
      ) : (
        <Button variant="ghost-muted" size="sm" className="-ml-1" onClick={onBack}>
          <ChevronLeft />
          {t('sessionQuestions.backToInbox', 'Inbox')}
        </Button>
      )}
      {page === 'archive' ? (
        <CurrentPage>{archive}</CurrentPage>
      ) : (
        <Button variant="ghost-muted" size="sm" onClick={onOpenArchive}>
          {archive}
          {archiveCount ? <span className="text-xs tabular-nums">{archiveCount}</span> : null}
        </Button>
      )}
      <div className="ml-auto flex shrink-0">{children}</div>
    </div>
  )
}
