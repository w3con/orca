import { mainI18n, translateMain } from '../i18n/main-i18n'
import { app, BrowserWindow, nativeTheme, type WebContents, type Event } from 'electron'
import { desktopPreloadPath, desktopRendererHtmlPath } from './desktop-bundle-paths'
import type { NativeSettingsProjection } from '../core-desktop/native-settings-projection'
import {
  isBackgroundLaunch,
  showWindowWithoutStealingFocus
} from './activation/foreground-activation-policy'
import { rectHasVisibleAreaOnAnyDisplay } from './presentation/window-bounds-validation'
import { sendToTrustedUIRenderer } from '../ipc/ui'
import { installPrivilegedWindowNavigationPolicy } from './security/privileged-window-navigation'
import type { UIZoomDirection } from '../../shared/app-lifecycle/windows/ui-zoom-level'
import type { KeybindingOverrides } from '../../shared/keybindings/types'
import { installCompanionWindowZoom, zoomCompanionWindow } from './companion-window-zoom'
import { sharedPreloadWindowArguments } from './shared-preload-window-arguments'
import { isMacAppPasteInput } from './editing/mac-app-paste-input'
import { sendAppMenuPasteRequest } from './editing/app-menu-paste-request'

type PopoutBounds = { x: number; y: number; width: number; height: number }

export type RememberedPopoutSpec = {
  /** Prefix of this window's log lines. */
  logTag: string
  /** Isolated session, so Chromium's per-origin zoom stays local to this window. */
  partition: string
  titleKey: string
  titleFallback: string
  /** The persisted UI field holding this window's last position and size. */
  boundsKey: 'dashboardPopoutBounds' | 'inboxPopoutBounds'
  /** The main renderer's channel for this window opening and closing. */
  openChangedChannel: string
  /** Picks this window's root inside the shared popout.html renderer entry. */
  rendererQuery?: Record<string, string>
  minWidth: number
  minHeight: number
  defaultWidth: number
  defaultHeight: number
}

export type RememberedPopoutWindow = {
  /** The live window, or null. */
  get(): BrowserWindow | null
  isRenderer(sender: WebContents): boolean
  /** Zoom this window when it has focus; false lets a menu action fall back to the main window. */
  zoomIfFocused(direction: UIZoomDirection): boolean
  /** Subscribe to open/close transitions in the main process. */
  onOpenChanged(listener: (open: boolean) => void): () => void
  /** Reuse a native-framed companion window with the main preload and the shared popout.html renderer. */
  createOrFocus(
    nativeSettings: NativeSettingsProjection | null,
    options?: { getKeybindings?: () => KeybindingOverrides | undefined }
  ): BrowserWindow
  /** Close with the owning main window so the window cannot become orphaned. */
  close(): void
}

function loadPopoutRenderer(
  window: BrowserWindow,
  query: Record<string, string> | undefined
): void {
  // Match main-window loading: dev server entry versus packaged emitted HTML.
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    const search = query ? `?${new URLSearchParams(query).toString()}` : ''
    void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/popout.html${search}`)
  } else {
    void window.loadFile(desktopRendererHtmlPath('popout.html'), query ? { query } : undefined)
  }
}

/** A single-instance popout window that remembers its bounds, follows the app zoom, and is reused across open requests. */
export function createRememberedPopoutWindow(spec: RememberedPopoutSpec): RememberedPopoutWindow {
  let popoutWindow: BrowserWindow | null = null
  const openListeners = new Set<(open: boolean) => void>()

  const get = (): BrowserWindow | null =>
    popoutWindow && !popoutWindow.isDestroyed() && !popoutWindow.webContents.isDestroyed()
      ? popoutWindow
      : null

  // The main renderer publishes only while open; notify its exact trusted window before local listeners.
  const broadcastOpenChanged = (open: boolean): void => {
    sendToTrustedUIRenderer(spec.openChangedChannel, open)
    for (const listener of openListeners) {
      listener(open)
    }
  }

  const resolveRestoredBounds = (
    nativeSettings: NativeSettingsProjection | null
  ): PopoutBounds | null => {
    const raw = nativeSettings?.getUI()[spec.boundsKey] ?? null
    if (
      raw &&
      raw.width >= spec.minWidth &&
      raw.height >= spec.minHeight &&
      rectHasVisibleAreaOnAnyDisplay(raw, spec.minWidth / 2, spec.minHeight / 2)
    ) {
      return raw
    }
    if (raw) {
      console.warn(`[${spec.logTag}] Discarding off-screen/near-min popout bounds:`, raw)
    }
    return null
  }

  const createOrFocus: RememberedPopoutWindow['createOrFocus'] = (nativeSettings, options = {}) => {
    if (popoutWindow && !popoutWindow.isDestroyed()) {
      if (popoutWindow.webContents.isCrashed()) {
        popoutWindow.webContents.reload()
      }
      if (popoutWindow.isMinimized()) {
        popoutWindow.restore()
      }
      if (!isBackgroundLaunch()) {
        popoutWindow.focus()
      }
      return popoutWindow
    }

    const savedBounds = resolveRestoredBounds(nativeSettings)

    // Serve-only: this window lists saved WSL hosts and their Connect, as the main window does.
    const window = new BrowserWindow({
      width: savedBounds?.width ?? spec.defaultWidth,
      height: savedBounds?.height ?? spec.defaultHeight,
      ...(savedBounds ? { x: savedBounds.x, y: savedBounds.y } : {}),
      minWidth: spec.minWidth,
      minHeight: spec.minHeight,
      title: translateMain(spec.titleKey, spec.titleFallback),
      show: false,
      autoHideMenuBar: true,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff',
      // Use native movable/closable chrome on every platform; the popout renders no custom titlebar.
      webPreferences: {
        preload: desktopPreloadPath(),
        sandbox: true,
        // Chromium shares zoom by origin; isolate the session to keep popout zoom local.
        partition: spec.partition,
        // No webviews run here; disable embedding and omit host identity so client-placed pages stay mirrors.
        webviewTag: false,
        additionalArguments: sharedPreloadWindowArguments()
      }
    })
    installPrivilegedWindowNavigationPolicy(window.webContents)
    // Isolated sessions do not inherit the main session's deny-by-default permission policy.
    window.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) =>
      callback(false)
    )
    window.webContents.session.setPermissionCheckHandler(() => false)
    popoutWindow = window
    broadcastOpenChanged(true)

    // Apply persisted app zoom or the popout always opens at 100%.
    window.webContents.on('dom-ready', () => {
      if (!window.isDestroyed()) {
        window.webContents.setZoomLevel(nativeSettings?.getUI().uiZoomLevel ?? 0)
      }
    })
    // Compare against last app zoom, not live window zoom, so local changes persist until app-wide zoom actually changes.
    let lastFollowedZoomLevel = nativeSettings?.getUI().uiZoomLevel ?? 0
    const unsubscribeUIChanged = nativeSettings?.onUIChanged((ui) => {
      const level = ui.uiZoomLevel ?? 0
      if (level === lastFollowedZoomLevel) {
        return
      }
      lastFollowedZoomLevel = level
      if (!window.isDestroyed()) {
        window.webContents.setZoomLevel(level)
      }
    })

    // No renderer shortcut routing exists here; handle paste and yield everything else.
    window.webContents.on('before-input-event', (event, input) => {
      if (isMacAppPasteInput(input)) {
        // Kitty-mode xterm encodes Cmd+V as CSI u and consumes it, so the Edit menu accelerator never fires.
        event.preventDefault()
        sendAppMenuPasteRequest(window.webContents)
      }
    })
    installCompanionWindowZoom(window, options.getKeybindings)

    window.once('ready-to-show', () => {
      showWindowWithoutStealingFocus(window)
    })

    // Freeze/debounce remembered bounds during teardown so resize events cannot replace them with minimum size.
    let boundsTimer: ReturnType<typeof setTimeout> | null = null
    let windowClosing = false
    const saveBounds = (): void => {
      if (boundsTimer) {
        clearTimeout(boundsTimer)
      }
      boundsTimer = setTimeout(() => {
        boundsTimer = null
        if (
          windowClosing ||
          window.isDestroyed() ||
          window.isMinimized() ||
          window.isFullScreen()
        ) {
          return
        }
        const bounds = window.getBounds()
        if (bounds.width < spec.minWidth || bounds.height < spec.minHeight) {
          return
        }
        void nativeSettings?.requestCoreWrite({
          kind: 'ui',
          updates: { [spec.boundsKey]: bounds }
        })
      }, 500)
    }
    window.on('resize', saveBounds)
    window.on('move', saveBounds)

    const freezeBounds = (event?: Event): void => {
      if (event?.defaultPrevented) {
        return
      }
      windowClosing = true
      if (boundsTimer) {
        clearTimeout(boundsTimer)
        boundsTimer = null
      }
    }
    window.on('close', freezeBounds)
    app.on('before-quit', freezeBounds)

    window.on('page-title-updated', (event) => {
      event.preventDefault()
    })
    const updateTitle = (): void => {
      if (!window.isDestroyed()) {
        window.setTitle(translateMain(spec.titleKey, spec.titleFallback))
      }
    }
    mainI18n.on('languageChanged', updateTitle)

    window.on('closed', () => {
      mainI18n.off('languageChanged', updateTitle)
      app.removeListener('before-quit', freezeBounds)
      unsubscribeUIChanged?.()
      if (popoutWindow === window) {
        popoutWindow = null
      }
      broadcastOpenChanged(false)
    })

    loadPopoutRenderer(window, spec.rendererQuery)
    return window
  }

  return {
    get,
    isRenderer: (sender) => get()?.webContents === sender,
    zoomIfFocused: (direction) => {
      const popout = get()
      if (!popout || !popout.isFocused()) {
        return false
      }
      zoomCompanionWindow(popout, direction)
      return true
    },
    onOpenChanged: (listener) => {
      openListeners.add(listener)
      return () => openListeners.delete(listener)
    },
    createOrFocus,
    close: () => {
      if (popoutWindow && !popoutWindow.isDestroyed()) {
        popoutWindow.close()
      }
      popoutWindow = null
    }
  }
}
