import { useCallback, useEffect, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useInboxPanelModel } from '../inbox/InboxPanel'
import {
  performInboxPopoutRequest,
  toInboxPopoutSnapshot,
  type InboxPopoutSnapshot
} from './inbox-popout-relay'

// Collapse a burst of Inbox changes into one publish.
const PUBLISH_DELAY_MS = 100

const snapshotKey = (snapshot: InboxPopoutSnapshot): string =>
  JSON.stringify({ ...snapshot, feed: { ...snapshot.feed, hidden: [...snapshot.feed.hidden] } })

/** Publishes the Inbox for its window and runs what that window asks, on the same model as the Inbox pane. */
export default function InboxPopoutPublisher(): null {
  const t = useTranslate()
  const model = useInboxPanelModel()
  const latest = useRef({ model, t })
  const lastKey = useRef<string | null>(null)
  useEffect(() => {
    latest.current = { model, t }
  })

  const publish = useCallback((force: boolean): void => {
    const snapshot = toInboxPopoutSnapshot(latest.current.model)
    const key = snapshotKey(snapshot)
    if (!force && key === lastKey.current) {
      return
    }
    lastKey.current = key
    window.api.inboxPopout.publishSnapshot(snapshot).catch((error: unknown) => {
      console.warn('Failed to publish the Inbox to its window:', error)
    })
  }, [])

  // Each render that changed what the Inbox shows is published once its changes settle.
  useEffect(() => {
    const timer = setTimeout(() => publish(false), PUBLISH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [model, publish])

  useEffect(() => {
    const offRequested = window.api.inboxPopout.onSnapshotRequested(() => publish(true))
    const offPerform = window.api.inboxPopout.onPerform((request) =>
      performInboxPopoutRequest(request, latest.current.model, latest.current.t)
    )
    return () => {
      offRequested()
      offPerform()
    }
  }, [publish])
  return null
}
