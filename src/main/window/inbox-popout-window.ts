import type { BrowserWindow, WebContents } from 'electron'
import type { UIZoomDirection } from '../../shared/app-lifecycle/windows/ui-zoom-level'
import { createRememberedPopoutWindow } from './remembered-popout-window'

// One Inbox window, reused across Pop Out requests.
const inboxPopout = createRememberedPopoutWindow({
  logTag: 'inbox-popout',
  partition: 'orca-inbox-popout',
  titleKey: 'native.dialog.inboxTitle',
  titleFallback: 'Orca Inbox',
  boundsKey: 'inboxPopoutBounds',
  openChangedChannel: 'inboxPopout:openChanged',
  rendererQuery: { surface: 'inbox' },
  minWidth: 340,
  minHeight: 360,
  defaultWidth: 460,
  defaultHeight: 760
})

export const getInboxPopoutWindow = (): BrowserWindow | null => inboxPopout.get()

export const isInboxPopoutRenderer = (sender: WebContents): boolean =>
  inboxPopout.isRenderer(sender)

/** Zoom the focused Inbox window; false lets menu actions fall back to the main window. */
export const zoomInboxPopoutIfFocused = (direction: UIZoomDirection): boolean =>
  inboxPopout.zoomIfFocused(direction)

export const onInboxPopoutOpenChanged = inboxPopout.onOpenChanged

export const createOrFocusInboxPopout = inboxPopout.createOrFocus

/** Close with the owning main window: the Inbox window only mirrors it. */
export const closeInboxPopout = inboxPopout.close
