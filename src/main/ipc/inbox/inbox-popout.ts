import { randomUUID } from 'node:crypto'
import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type { Store } from '../../persistence/loading-store/store'
import { createStoreNativeSettingsProjection } from '../../core-desktop/native-settings-projection'
import type { KeybindingService } from '../../keybindings/keybinding-service'
import {
  isInboxPopoutRequest,
  type InboxPopoutResult
} from '../../../shared/owner-inbox/inbox-popout-request'
import {
  createOrFocusInboxPopout,
  getInboxPopoutWindow,
  isInboxPopoutRenderer,
  onInboxPopoutOpenChanged
} from '../../window/inbox-popout-window'
import {
  getTrustedUIRendererWebContents,
  isTrustedUIRenderer,
  sendToTrustedUIRenderer
} from '../ui'

// A write may wait on a slow paired server, so the main window gets a long while to answer.
const PERFORM_TIMEOUT_MS = 120_000

// Replay at once on mount; clear on close so a later window never shows a previous session's Inbox.
let lastSnapshot: object | null = null
const pendingPerforms = new Map<string, (result: InboxPopoutResult) => void>()

function failure(message: string): InboxPopoutResult {
  return { ok: false, error: { message } }
}

function asPopoutResult(value: unknown): InboxPopoutResult {
  if (typeof value === 'object' && value !== null && 'ok' in value) {
    if (value.ok === true) {
      return { ok: true, value: 'value' in value ? value.value : undefined }
    }
    const error = 'error' in value && typeof value.error === 'object' ? value.error : null
    const message = error && 'message' in error ? error.message : null
    const code = error && 'code' in error ? error.code : null
    return {
      ok: false,
      error: {
        message: typeof message === 'string' ? message : 'The Inbox request failed.',
        ...(typeof code === 'string' ? { code } : {})
      }
    }
  }
  return failure('The main window sent no answer.')
}

/** Sends the window's request to the main window and waits for its answer. */
function performInMainWindow(request: unknown): Promise<InboxPopoutResult> {
  if (!isInboxPopoutRequest(request)) {
    return Promise.resolve(failure('Unknown Inbox request.'))
  }
  const mainRenderer = getTrustedUIRendererWebContents()
  if (!mainRenderer) {
    return Promise.resolve(failure('The main window is not available.'))
  }
  const requestId = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingPerforms.delete(requestId)
      resolve(failure('The main window did not answer in time.'))
    }, PERFORM_TIMEOUT_MS)
    pendingPerforms.set(requestId, (result) => {
      clearTimeout(timer)
      resolve(result)
    })
    mainRenderer.send('inboxPopout:perform', { requestId, request })
  })
}

export function registerInboxPopoutHandlers(
  store: Store,
  keybindings?: KeybindingService,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const nativeSettings = createStoreNativeSettingsProjection(store)
  if (ipc === ipcMain) {
    ipcMain.removeHandler('inboxPopout:open')
    ipcMain.removeHandler('inboxPopout:getOpen')
    ipcMain.removeHandler('inboxPopout:publishSnapshot')
    ipcMain.removeHandler('inboxPopout:requestSnapshot')
    ipcMain.removeHandler('inboxPopout:perform')
    ipcMain.removeHandler('inboxPopout:performReply')
  }

  onInboxPopoutOpenChanged((open) => {
    if (!open) {
      lastSnapshot = null
    }
  })

  ipc.handle('inboxPopout:open', (event): void => {
    if (!isTrustedUIRenderer(event.sender)) {
      return
    }
    createOrFocusInboxPopout(nativeSettings, {
      getKeybindings: () => keybindings?.getOverrides()
    })
  })

  ipc.handle('inboxPopout:getOpen', (event): boolean =>
    isTrustedUIRenderer(event.sender) ? getInboxPopoutWindow() !== null : false
  )

  ipc.handle('inboxPopout:publishSnapshot', (event, snapshot: unknown): void => {
    if (!isTrustedUIRenderer(event.sender) || typeof snapshot !== 'object' || snapshot === null) {
      return
    }
    lastSnapshot = snapshot
    getInboxPopoutWindow()?.webContents.send('inboxPopout:snapshot', snapshot)
  })

  // Replay immediately, then ask the main window for fresh state.
  ipc.handle('inboxPopout:requestSnapshot', (event): void => {
    if (!isInboxPopoutRenderer(event.sender)) {
      return
    }
    if (lastSnapshot) {
      event.sender.send('inboxPopout:snapshot', lastSnapshot)
    }
    sendToTrustedUIRenderer('inboxPopout:snapshotRequested', null)
  })

  ipc.handle('inboxPopout:perform', (event, request: unknown): Promise<InboxPopoutResult> =>
    isInboxPopoutRenderer(event.sender)
      ? performInMainWindow(request)
      : Promise.resolve(failure('Not available from this window.'))
  )

  ipc.handle('inboxPopout:performReply', (event, requestId: unknown, result: unknown): void => {
    if (!isTrustedUIRenderer(event.sender) || typeof requestId !== 'string') {
      return
    }
    const settle = pendingPerforms.get(requestId)
    if (settle) {
      pendingPerforms.delete(requestId)
      settle(asPopoutResult(result))
    }
  })
}
