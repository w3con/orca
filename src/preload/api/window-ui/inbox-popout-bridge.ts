import { ipcRenderer } from 'electron'
import type {
  InboxPopoutRequest,
  InboxPopoutResult
} from '../../../shared/owner-inbox/inbox-popout-request'
import type { PreloadApi } from '../../api-types'

export const inboxPopoutApi = {
  open: (): Promise<void> => ipcRenderer.invoke('inboxPopout:open'),
  getOpen: (): Promise<boolean> => ipcRenderer.invoke('inboxPopout:getOpen'),
  onOpenChanged: (callback: (open: boolean) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, open: boolean): void => callback(open)
    ipcRenderer.on('inboxPopout:openChanged', listener)
    return () => ipcRenderer.removeListener('inboxPopout:openChanged', listener)
  },
  publishSnapshot: (snapshot: unknown): Promise<void> =>
    ipcRenderer.invoke('inboxPopout:publishSnapshot', snapshot),
  onSnapshotRequested: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('inboxPopout:snapshotRequested', listener)
    return () => ipcRenderer.removeListener('inboxPopout:snapshotRequested', listener)
  },
  onPerform: (
    callback: (request: InboxPopoutRequest) => Promise<InboxPopoutResult>
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      message: { requestId: string; request: InboxPopoutRequest }
    ): void => {
      void callback(message.request).then((result) =>
        ipcRenderer.invoke('inboxPopout:performReply', message.requestId, result)
      )
    }
    ipcRenderer.on('inboxPopout:perform', listener)
    return () => ipcRenderer.removeListener('inboxPopout:perform', listener)
  },
  requestSnapshot: (): Promise<void> => ipcRenderer.invoke('inboxPopout:requestSnapshot'),
  onSnapshot: (callback: (snapshot: unknown) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: unknown): void =>
      callback(snapshot)
    ipcRenderer.on('inboxPopout:snapshot', listener)
    return () => ipcRenderer.removeListener('inboxPopout:snapshot', listener)
  },
  perform: (request: InboxPopoutRequest): Promise<InboxPopoutResult> =>
    ipcRenderer.invoke('inboxPopout:perform', request)
} satisfies PreloadApi['inboxPopout']
