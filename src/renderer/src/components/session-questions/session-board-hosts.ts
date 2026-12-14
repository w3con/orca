// Which computers' session boards the Inbox reads: this app's own runtime, and each of the owner's own paired
// servers (SSH or network) that is connected and serves the board. A teammate's or shared agent's host is never one.
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { runtimeHostConnectionStateForEntry } from '@/runtime/hosts/connections/runtime-host-connection-state'
import { useSyncExternalStore } from 'react'
import {
  listedSharedBotHostEnvironmentIds,
  sharedBotHostsHydrated,
  subscribeSharedBotHosts,
  useSharedBotHosts
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { botHostTarget } from '@/lib/bot-hosts'
import { recomputeOn } from '@/lib/recompute-on'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getHostDisplayLabelOverrides } from '../../../../shared/execution-host/host-setting-overrides'
import { lastVerifiedRuntimeStatus } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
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
  for (const environment of input.runtimeEnvironments) {
    const hostId = toRuntimeExecutionHostId(environment.id)
    // A shared agent's host answers as a teammate's device: never the owner's own board. (A teammate's
    // viewed workspace is in no catalog, so never here.)
    if (shared.includes(environment.id)) {
      continue
    }
    const entry = input.runtimeStatusByEnvironmentId.get(environment.id)
    const connection = runtimeHostConnectionStateForEntry(entry)
    const connected = connection === 'connected' || connection === 'workspace-window-closed'
    const status = connected ? lastVerifiedRuntimeStatus(entry) : null
    if (!status?.capabilities?.includes(SESSION_BOARD_RUNTIME_CAPABILITY)) {
      continue
    }
    hosts.push({
      hostId,
      target: botHostTarget(hostId),
      name: input.labelOverrides?.get(hostId) ?? environment.name
    })
  }
  return hosts
}

/** The host a board target reaches: a paired server by its environment, else this computer. */
export function boardTargetHostId(target: RuntimeClientTarget): ExecutionHostId {
  return target.kind === 'environment'
    ? toRuntimeExecutionHostId(target.environmentId)
    : LOCAL_EXECUTION_HOST_ID
}

const NO_ENVIRONMENTS: SessionBoardHostsInput['runtimeEnvironments'] = []
let keptKey = ''
let kept: readonly SessionBoardHost[] = [LOCAL_BOARD_HOST]

// Readers key effects on the list, so an unchanged one keeps its identity across renders.
function keepHosts(hosts: readonly SessionBoardHost[]): readonly SessionBoardHost[] {
  const key = hosts.map((host) => `${host.hostId}\0${host.name}`).join('\n')
  if (key !== keptKey) {
    keptKey = key
    kept = hosts
  }
  return kept
}

/** The board hosts now, the same array while they stay the same. */
export function useSessionBoardHosts(): readonly SessionBoardHost[] {
  const environments = useAppStore((state) => state.runtimeEnvironments) ?? NO_ENVIRONMENTS
  const overrides = useAppStore((state) => state.settings?.hostSettingOverrides)
  const statuses = useRuntimeStatusByEnvironmentId()
  // Subscribed so a share arriving or ending, or main's first answer (even "no sharing"), re-checks every server.
  const shared = useSharedBotHosts()
  const listed = useSyncExternalStore(subscribeSharedBotHosts, sharedBotHostsHydrated)
  return recomputeOn([shared, listed], () =>
    keepHosts(
      computeSessionBoardHosts(
        {
          runtimeEnvironments: environments,
          runtimeStatusByEnvironmentId: statuses,
          labelOverrides: getHostDisplayLabelOverrides({ hostSettingOverrides: overrides })
        },
        { webClient: isPairedWebClientWindow() }
      )
    )
  )
}
