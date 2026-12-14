import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installSharedBotHostCatalog,
  sharedBotHostsAnswered
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { runtimeEnvironmentStatusFromSnapshot } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
import type { RuntimeStatus } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { SESSION_BOARD_RUNTIME_CAPABILITY } from '../../../../shared/session-board/session-board-runtime-capability'
import { computeSessionBoardHosts } from './session-board-hosts'

const SHARED_ENV = 'shared-env'

function connected(environmentId: string, capabilities: string[]) {
  return runtimeEnvironmentStatusFromSnapshot({
    environmentId,
    pairingRevision: 0,
    sequence: 1,
    checkedAt: 1,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: host selection reads only capabilities.
    status: { runtimeId: `${environmentId}-runtime`, capabilities } as unknown as RuntimeStatus,
    verification: 'verified',
    transport: 'ready'
  })
}

const BOARD = [SESSION_BOARD_RUNTIME_CAPABILITY]
const statuses = new Map([
  ['own-ssh', connected('own-ssh', BOARD)],
  ['older', connected('older', [])],
  [SHARED_ENV, connected(SHARED_ENV, BOARD)]
])
const environments = [
  { id: 'own-ssh', name: 'Build box' },
  { id: 'older', name: 'Old server' },
  { id: 'offline', name: 'Laptop' },
  { id: SHARED_ENV, name: 'Shared' }
]

let stopCatalog: () => void = () => {}

beforeEach(async () => {
  vi.stubGlobal('window', {
    api: {
      sharedBotHosts: {
        onChanged: () => () => {},
        list: async () => ({
          sharing: true,
          hosts: [
            {
              environmentId: SHARED_ENV,
              shareId: 'share-1',
              botId: 'bot-1',
              botName: 'Ivy',
              ownerName: 'A teammate',
              link: 'live',
              holds: true,
              held: []
            }
          ],
          requests: []
        })
      }
    }
  })
  stopCatalog = installSharedBotHostCatalog()
  await sharedBotHostsAnswered()
})

afterEach(() => {
  stopCatalog()
  vi.unstubAllGlobals()
})

describe('the computers whose session board the Inbox reads', () => {
  it("is this computer and the owner's own connected servers that serve it, never a teammate's", () => {
    const hosts = computeSessionBoardHosts(
      { runtimeEnvironments: environments, runtimeStatusByEnvironmentId: statuses },
      { webClient: false }
    )
    expect(hosts.map(({ hostId, target, name }) => ({ hostId, target, name }))).toEqual([
      { hostId: 'local', target: { kind: 'local' }, name: null },
      {
        hostId: 'runtime:own-ssh',
        target: { kind: 'environment', environmentId: 'own-ssh' },
        name: 'Build box'
      }
    ])
  })
})
