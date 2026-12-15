// Which computers' owner inboxes the Inbox reads: this app's own runtime, and each of the owner's own paired
// servers (SSH or network) that is connected and serves the inbox. A teammate's or shared agent's host is never one.
import { useSyncExternalStore } from 'react'
import type { AppState } from '@/store/types'
import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import {
  listedSharedBotHostEnvironmentIds,
  subscribeSharedBotHosts
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { botHostTarget } from '@/lib/bot-hosts'
import { emitOwnerInboxChangedWindowEvent } from '@/lib/owner-inbox-changed-window-event'
import { catalogServerCapabilities } from '@/lib/catalog-server-capability'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getHostDisplayLabelOverrides } from '../../../../shared/execution-host/host-setting-overrides'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { OWNER_INBOX_RUNTIME_CAPABILITY } from '../../../../shared/owner-inbox/owner-inbox-runtime-capability'

/** A computer whose owner inbox the Inbox reads; `name` is null for this app's own. */
export type InboxHost = {
  hostId: ExecutionHostId
  target: RuntimeClientTarget
  name: string | null
}

export type InboxHostsInput = {
  runtimeEnvironments: readonly Pick<
    NonNullable<AppState['runtimeEnvironments']>[number],
    'id' | 'name'
  >[]
  runtimeStatusByEnvironmentId: RuntimeStatuses
  labelOverrides?: ReadonlyMap<ExecutionHostId, string>
}

export const LOCAL_INBOX_HOST: InboxHost = {
  hostId: LOCAL_EXECUTION_HOST_ID,
  target: botHostTarget(LOCAL_EXECUTION_HOST_ID),
  name: null
}

/**
 * This app's runtime first, then each catalogued server that is connected and advertises the inbox; one that
 * isn't is skipped without a word. A paired web window lists its servers only, under the host id the bot
 * catalog keys them by; elsewhere this computer is alone until main has listed the shared agents' hosts.
 */
export function computeInboxHosts(
  input: InboxHostsInput,
  { webClient }: { webClient: boolean }
): InboxHost[] {
  const hosts = webClient ? [] : [LOCAL_INBOX_HOST]
  // Until main has said which hosts are shared agents' (or if it could not), any server may be a teammate's.
  const shared = listedSharedBotHostEnvironmentIds()
  if (!shared) {
    return hosts
  }
  const servers = catalogServerCapabilities(
    input.runtimeEnvironments,
    input.runtimeStatusByEnvironmentId,
    OWNER_INBOX_RUNTIME_CAPABILITY
  )
  for (const { environment, hostId, serves } of servers) {
    // A shared agent's host answers as a teammate's device: never the owner's own inbox. (A teammate's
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

let hosts: readonly InboxHost[] = [LOCAL_INBOX_HOST]
const listeners = new Set<() => void>()

// Readers act on a change of host or name only, so an unchanged list keeps its identity.
function setInboxHosts(next: readonly InboxHost[]): void {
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

/** Keeps the inbox hosts in step with the server catalog, each server's status, its label and the shared hosts. */
export function installInboxHostListing(webClient: boolean): () => void {
  const sync = (): void => {
    const state = useAppStore.getState()
    setInboxHosts(
      computeInboxHosts(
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
  const stopStore = subscribeAppStoreKeys(
    ['runtimeEnvironments', 'runtimeStatusByEnvironmentId', 'settings'],
    sync
  )
  return () => {
    stopShared()
    stopStore()
    setInboxHosts([LOCAL_INBOX_HOST])
  }
}

/** Follows the inbox hosts, and tells this app's windows what its own runtime says changed in its inbox. */
export function installInboxLifetime(webClient: boolean): () => void {
  const stopListing = installInboxHostListing(webClient)
  const stopNotices = window.api.runtime.onOwnerInboxChanged?.((change) =>
    emitOwnerInboxChangedWindowEvent(LOCAL_EXECUTION_HOST_ID, change)
  )
  return () => {
    stopListing()
    stopNotices?.()
  }
}

export function readInboxHosts(): readonly InboxHost[] {
  return hosts
}

export function subscribeInboxHosts(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The inbox hosts now, the same array while they stay the same. */
export function useInboxHosts(): readonly InboxHost[] {
  return useSyncExternalStore(subscribeInboxHosts, readInboxHosts, readInboxHosts)
}
