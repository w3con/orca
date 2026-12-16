import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcMainInvokeEvent } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type { IpcHandleListener } from '../lazy-ipc-handle-group'
import { isInboxPopoutRequest } from '../../../shared/owner-inbox/inbox-popout-request'

type FakeSender = { id: string }
const POPOUT: FakeSender = { id: 'popout' }
const MAIN: FakeSender = { id: 'main' }
const STRANGER: FakeSender = { id: 'stranger' }

const mainRenderer = { send: vi.fn() }
const createOrFocus = vi.fn()

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), removeHandler: vi.fn() } }))
vi.mock('../../window/inbox-popout-window', () => ({
  createOrFocusInboxPopout: (...args: unknown[]) => createOrFocus(...args),
  getInboxPopoutWindow: () => ({ webContents: { send: vi.fn() } }),
  isInboxPopoutRenderer: (sender: unknown) => sender === POPOUT,
  onInboxPopoutOpenChanged: vi.fn()
}))
vi.mock('../ui', () => ({
  isTrustedUIRenderer: (sender: unknown) => sender === MAIN,
  getTrustedUIRendererWebContents: () => mainRenderer,
  sendToTrustedUIRenderer: vi.fn()
}))
vi.mock('../../core-desktop/native-settings-projection', () => ({
  createStoreNativeSettingsProjection: () => ({})
}))

const handlers = new Map<string, IpcHandleListener>()

async function call(channel: string, sender: FakeSender, ...args: unknown[]): Promise<unknown> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handlers read only `sender`.
  const event = { sender } as unknown as IpcMainInvokeEvent
  return handlers.get(channel)?.(event, ...args)
}

describe('the Inbox window may reach the Inbox requests and nothing beyond them', () => {
  beforeEach(async () => {
    handlers.clear()
    mainRenderer.send.mockClear()
    createOrFocus.mockClear()
    const { registerInboxPopoutHandlers } = await import('./inbox-popout')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked projection never reads the store.
    registerInboxPopoutHandlers({} as Store, undefined, {
      handle: (channel, listener) => void handlers.set(channel, listener)
    })
  })

  it('serves an Inbox request only to the Inbox window, and only for a kind the Inbox has', async () => {
    const request = { kind: 'answer', payload: {} }
    expect(await call('inboxPopout:perform', STRANGER, request)).toMatchObject({ ok: false })
    expect(await call('inboxPopout:perform', MAIN, request)).toMatchObject({ ok: false })
    expect(mainRenderer.send).not.toHaveBeenCalled()

    for (const kind of ['revealAgent', 'dashboard:publishSnapshot', 'runtime:call', '']) {
      expect(isInboxPopoutRequest({ kind, payload: {} })).toBe(false)
      expect(await call('inboxPopout:perform', POPOUT, { kind, payload: {} })).toMatchObject({
        ok: false
      })
    }
    expect(mainRenderer.send).not.toHaveBeenCalled()

    void call('inboxPopout:perform', POPOUT, request)
    expect(mainRenderer.send).toHaveBeenCalledWith(
      'inboxPopout:perform',
      expect.objectContaining({ request })
    )
  })

  it('leaves opening the window and publishing to the main window', async () => {
    await call('inboxPopout:open', POPOUT)
    await call('inboxPopout:open', STRANGER)
    expect(createOrFocus).not.toHaveBeenCalled()
    await call('inboxPopout:open', MAIN)
    expect(createOrFocus).toHaveBeenCalledTimes(1)
    expect(await call('inboxPopout:getOpen', POPOUT)).toBe(false)
  })
})
