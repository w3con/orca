import { ChevronLeft } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

// Session History's header title; the other page reads muted until hovered.
const PAGE_TITLE = 'truncate text-xs font-semibold'
const OTHER_PAGE = `flex min-w-0 items-center gap-1 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 ${PAGE_TITLE}`

function CurrentPage({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <h2 aria-current="page" className={`${PAGE_TITLE} text-foreground`}>
      {children}
    </h2>
  )
}

/** The Inbox's two pages as tabs of one header, as Session History's: the open one bright, the actions at the right, the chips below. */
export function InboxPageHeader({
  page,
  archiveCount,
  onOpenArchive,
  onBack,
  actions,
  children
}: {
  page: 'feed' | 'archive'
  /** The archive count shown beside Archive on the feed, such as "12" or "200+"; hidden when empty. */
  archiveCount?: string
  onOpenArchive?: () => void
  onBack?: () => void
  /** The page's actions, the filter last. */
  actions: React.ReactNode
  /** Under the title row, e.g. the source chips. */
  children?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const archive = t('sessionQuestions.archive', 'Archive')
  return (
    <div className="shrink-0 border-b border-sidebar-border px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {page === 'feed' ? (
            <CurrentPage>{t('sessionQuestions.tab', 'Inbox')}</CurrentPage>
          ) : (
            <button type="button" className={OTHER_PAGE} onClick={onBack}>
              <ChevronLeft className="size-3 shrink-0" />
              {t('sessionQuestions.backToInbox', 'Inbox')}
            </button>
          )}
          {page === 'archive' ? (
            <CurrentPage>{archive}</CurrentPage>
          ) : (
            <button type="button" className={OTHER_PAGE} onClick={onOpenArchive}>
              {archive}
              {archiveCount ? (
                <span className="text-[11px] font-normal tabular-nums text-muted-foreground">
                  {archiveCount}
                </span>
              ) : null}
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">{actions}</div>
      </div>
      {children ? <div className="mt-2 flex flex-col gap-2 empty:hidden">{children}</div> : null}
    </div>
  )
}
