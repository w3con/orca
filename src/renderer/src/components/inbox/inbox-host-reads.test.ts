import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emitOwnerInboxStreamCameBackWindowEvent } from '@/lib/owner-inbox-changed-window-event'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { createInboxHostReads } from './inbox-host-reads'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: vi.fn() }))
vi.mock('./inbox-hosts', () => ({
  readInboxHosts: () => [
    {
      hostId: 'runtime:box',
      target: { kind: 'environment', environmentId: 'box' },
      name: 'Box'
    }
  ],
  subscribeInboxHosts: () => () => {}
}))

type Answer = (value: string) => void

let answers: Answer[]

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  answers = []
  vi.mocked(callRuntimeRpc).mockImplementation(
    () => new Promise((resolve) => answers.push((value) => resolve(value)))
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe("an inbox host's reads", () => {
  it("drop an answer sent before the host's event stream came back, and read the host again", async () => {
    const reads = createInboxHostReads<string>({
      method: 'inbox.owner.counts',
      params: () => ({}),
      onChange: () => {}
    })
    reads.start()
    expect(answers).toHaveLength(1)

    emitOwnerInboxStreamCameBackWindowEvent('runtime:box')
    answers[0]('from before the outage')
    await vi.waitFor(() => expect(answers).toHaveLength(2))
    expect(reads.reads.get('runtime:box')?.value).toBeNull()

    answers[1]('from after it')
    await vi.waitFor(() => expect(reads.reads.get('runtime:box')?.value).toBe('from after it'))
    reads.stop()
  })
})
