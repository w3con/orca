import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ARCHIVE_PAGE, type InboxPanelModel } from '../inbox/InboxPanel'
import {
  askToRetryRead,
  askToSetArchiveLimit,
  askToSetSourceFilter,
  isInboxPopoutSnapshot,
  relayedInboxOwnerActions,
  type InboxPopoutSnapshot
} from './inbox-popout-relay'

const actions = relayedInboxOwnerActions(({ title, description }) =>
  toast.error(title, { description })
)

/** The Inbox page's model in the Inbox window: the main window's Inbox, as it publishes it, with every write sent back
 *  to it. Null until the first snapshot lands. */
export function useRelayedInboxPanelModel(): InboxPanelModel | null {
  const [snapshot, setSnapshot] = useState<InboxPopoutSnapshot | null>(null)
  const [archiveLimit, setArchiveLimit] = useState(ARCHIVE_PAGE)

  useEffect(() => {
    const off = window.api.inboxPopout.onSnapshot((next) => {
      if (isInboxPopoutSnapshot(next)) {
        setSnapshot(next)
      }
    })
    void window.api.inboxPopout.requestSnapshot()
    return off
  }, [])

  return useMemo(
    () =>
      snapshot && {
        feed: snapshot.feed,
        absent: snapshot.absent,
        savedFilter: snapshot.savedFilter,
        setSourceFilter: (filter) => void askToSetSourceFilter(filter),
        archiveLimit,
        setArchiveLimit: (limit) => {
          setArchiveLimit(limit)
          void askToSetArchiveLimit(limit)
        },
        retryRead: () => void askToRetryRead(),
        actions
      },
    [snapshot, archiveLimit]
  )
}
