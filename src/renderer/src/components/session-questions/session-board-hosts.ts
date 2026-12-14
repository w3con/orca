// Which computers' session boards the Inbox reads: this app's own runtime, and each of the owner's own paired
// servers (SSH or network) that is connected and serves the board. A teammate's or shared agent's host is never one.
import { useSyncExternalStore } from 'react'
import type { AppState } from '@/store/types'
import { subscribeStoreWithStatuses } from '@/store/slices/runtime-status/views/runtime-status-subscriptions'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import {
  listedSharedBotHostEnvironmentIds,
  subscribeSharedBotHosts
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { botHostTarget } from '@/lib/bot-hosts'
import { catalogServerCapabilities } from '@/lib/catalog-server-capability'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getHostDisplayLabelOverrides } from '../../../../shared/execution-host/host-setting-overrides'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { SESSION_BOARD_RUNTIME_CAPABILITY } from '../../../../shared/session-board/session-board-runtime-capability'

/** A computer whose board the Inbox reads; `name` is null for this app's own. */
export type SessionBoardHost = {
  hostId: ExecutionHostId
  target: RuntimeClientTarget
  name: string | null
}

export type SessionBoardHostsInput = {
  runtimeEnvironments: readonly Pick<
    NonNullable<AppState['runtimeEnvironments']>[number],
    'id' | 'name'
  >[]
  runtimeStatusByEnvironmentId: RuntimeStatuses
  labelOverrides?: ReadonlyMap<ExecutionHostId, string>
}

export const LOCAL_BOARD_HOST: SessionBoardHost = {
  hostId: LOCAL_EXECUTION_HOST_ID,
  target: botHostTarget(LOCAL_EXECUTION_HOST_ID),
  name: null
}

/**
 * This app's runtime first, then each catalogued server that is connected and advertises the board; one that
 * isn't is skipped without a word. In a paired web window this app's runtime is the server, so it alone; and
 * this computer alone until main has listed the shared agents' hosts.
 */
export function computeSessionBoardHosts(
  input: SessionBoardHostsInput,
  { webClient }: { webClient: boolean }
): SessionBoardHost[] {
  const hosts = [LOCAL_BOARD_HOST]
  // Until main has said which hosts are shared agents' (or if it could not), any server may be a teammate's.
  const shared = webClient ? null : listedSharedBotHostEnvironmentIds()
  if (!shared) {
    return hosts
  }
  const servers = catalogServerCapabilities(
    input.runtimeEnvironments,
    input.runtimeStatusByEnvironmentId,
    SESSION_BOARD_RUNTIME_CAPABILITY
  )
  for (const { environment, hostId, serves } of servers) {
    // A shared agent's host answers as a teammate's device: never the owner's own board. (A teammate's
    // viewed workspace is in no catalog, so never here.)
    if (serves && !shared.includes(environment.id)) {
      hosts.push({
        hostId,
        target: botHostTarget(hostId),
        name: input.labelOverrides?.get(hostId) ?? environment.name
      })
    }
  }
  return hosts
}

/** The host a board target reaches: a paired server by its environment, else this computer. */
export function boardTargetHostId(target: RuntimeClientTarget): ExecutionHostId {
  return target.kind === 'environment'
    ? toRuntimeExecutionHostId(target.environmentId)
    : LOCAL_EXECUTION_HOST_ID
}

let hosts: readonly SessionBoardHost[] = [LOCAL_BOARD_HOST]
const listeners = new Set<() => void>()

// Readers act on a change of host or name only, so an unchanged list keeps its identity.
function setSessionBoardHosts(next: readonly SessionBoardHost[]): void {
  const same =
    next.length === hosts.length &&
    next.every(
      (host, index) => host.hostId === hosts[index].hostId && host.name === hosts[index].name
    )
  if (!same) {
    hosts = next
    listeners.forEach((listener) => listener())
  }
}

type SessionBoardHostsStoreState = Pick<
  AppState,
  'runtimeEnvironments' | 'runtimeStatusByEnvironmentId' | 'settings'
>

/** Keeps the board hosts in step with the server catalog, each server's status, its label and the shared hosts. */
export function installSessionBoardHostListing(
  store: {
    getState: () => SessionBoardHostsStoreState
    subscribe: (
      listener: (state: SessionBoardHostsStoreState, previous: SessionBoardHostsStoreState) => void
    ) => () => void
  },
  webClient: boolean
): () => void {
  const sync = (): void => {
    const state = store.getState()
    setSessionBoardHosts(
      computeSessionBoardHosts(
        {
          runtimeEnvironments: state.runtimeEnvironments ?? [],
          runtimeStatusByEnvironmentId: state.runtimeStatusByEnvironmentId,
          labelOverrides: getHostDisplayLabelOverrides(state.settings)
        },
        { webClient }
      )
    )
  }
  sync()
  // A share arriving or ending, or main's first answer (even "no sharing"), re-checks every server.
  const stopShared = subscribeSharedBotHosts(sync)
  const stopStore = subscribeStoreWithStatuses(store, (state, previous, statuses, before) => {
    if (
      state.runtimeEnvironments !== previous.runtimeEnvironments ||
      statuses !== before ||
      state.settings?.hostSettingOverrides !== previous.settings?.hostSettingOverrides
    ) {
      sync()
    }
  })
  return () => {
    stopShared()
    stopStore()
    setSessionBoardHosts([LOCAL_BOARD_HOST])
  }
}

export function readSessionBoardHosts(): readonly SessionBoardHost[] {
  return hosts
}

export function subscribeSessionBoardHosts(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The board hosts now, the same array while they stay the same. */
export function useSessionBoardHosts(): readonly SessionBoardHost[] {
  return useSyncExternalStore(
    subscribeSessionBoardHosts,
    readSessionBoardHosts,
    readSessionBoardHosts
  )
}
