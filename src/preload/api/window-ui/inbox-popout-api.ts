import type {
  InboxPopoutRequest,
  InboxPopoutResult
} from '../../../shared/owner-inbox/inbox-popout-request'

/** The snapshot's shape is for the Inbox's two ends to agree on; this bridge only carries it. */
export type InboxPopoutApi = {
  /** Opens the Inbox window, or focuses it when it is open (main window). */
  open: () => Promise<void>
  getOpen: () => Promise<boolean>
  onOpenChanged: (callback: (open: boolean) => void) => () => void
  /** Main window: sends the Inbox as it shows now to the window. */
  publishSnapshot: (snapshot: unknown) => Promise<void>
  onSnapshotRequested: (callback: () => void) => () => void
  /** Main window: carries out the Inbox window's request and returns what came of it. */
  onPerform: (callback: (request: InboxPopoutRequest) => Promise<InboxPopoutResult>) => () => void
  /** Inbox window: asks for the current snapshot, and hears each one. */
  requestSnapshot: () => Promise<void>
  onSnapshot: (callback: (snapshot: unknown) => void) => () => void
  perform: (request: InboxPopoutRequest) => Promise<InboxPopoutResult>
}
