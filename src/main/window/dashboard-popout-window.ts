import type { BrowserWindow, WebContents } from 'electron'
import type { UIZoomDirection } from '../../shared/app-lifecycle/windows/ui-zoom-level'
import { createRememberedPopoutWindow } from './remembered-popout-window'

// Reuse the companion window across Pop Out requests.
const dashboardPopout = createRememberedPopoutWindow({
  logTag: 'dashboard-popout',
  partition: 'orca-dashboard-popout',
  titleKey: 'native.dialog.dashboardTitle',
  titleFallback: 'Orca Agent Dashboard',
  boundsKey: 'dashboardPopoutBounds',
  openChangedChannel: 'dashboard:popoutOpenChanged',
  minWidth: 480,
  minHeight: 360,
  defaultWidth: 960,
  defaultHeight: 720
})

/** Live popout for snapshot relaying, or null. */
export const getDashboardPopoutWindow = (): BrowserWindow | null => dashboardPopout.get()

export const isDashboardPopoutRenderer = (sender: WebContents): boolean =>
  dashboardPopout.isRenderer(sender)

/** Zoom the focused popout; return false so menu actions can fall back to the main window. */
export const zoomDashboardPopoutIfFocused = (direction: UIZoomDirection): boolean =>
  dashboardPopout.zoomIfFocused(direction)

/** In-process listeners (the dashboard relay clears its cached snapshot on close). */
export const onDashboardPopoutOpenChanged = dashboardPopout.onOpenChanged

export const createOrFocusDashboardPopout = dashboardPopout.createOrFocus

/** Close with the owning main window so the dashboard cannot become orphaned. */
export const closeDashboardPopout = dashboardPopout.close
