import { Suspense, useEffect, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'

// The Inbox's code loads only once its window opens.
const InboxPopoutPublisher = lazy(() => import('./InboxPopoutPublisher'))

/** Whether the Inbox window is open, kept as the main process reports it. */
function useInboxPopoutOpen(): boolean {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let disposed = false
    const off = window.api.inboxPopout.onOpenChanged(setOpen)
    // Recover an already-open window after this renderer reloads.
    void window.api.inboxPopout.getOpen().then((isOpen) => {
      if (!disposed && isOpen) {
        setOpen(true)
      }
    })
    return () => {
      disposed = true
      off()
    }
  }, [])
  return open
}

/** Mounted in the main window: while the Inbox window is open, it publishes the Inbox to it and runs its requests. */
export default function InboxPopoutGate(): React.JSX.Element | null {
  return useInboxPopoutOpen() ? (
    <Suspense fallback={null}>
      <InboxPopoutPublisher />
    </Suspense>
  ) : null
}
