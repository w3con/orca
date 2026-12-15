import {
  normalizeExecutionHostId,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import type { OwnerInboxChange } from '../../../shared/owner-inbox/owner-inbox-entry'

const OWNER_INBOX_CHANGED_EVENT = 'orca:owner-inbox-changed'

type OwnerInboxChangedDetail = { hostId: ExecutionHostId; change: OwnerInboxChange }

export function emitOwnerInboxChangedWindowEvent(
  hostId: ExecutionHostId,
  change: OwnerInboxChange
): void {
  window.dispatchEvent(
    new CustomEvent<OwnerInboxChangedDetail>(OWNER_INBOX_CHANGED_EVENT, {
      detail: { hostId, change }
    })
  )
}

/** Hears one host's changes to what agent sessions keep for their owner. */
export function onOwnerInboxChanged(
  listener: (change: OwnerInboxChange) => void,
  hostId: ExecutionHostId
): () => void {
  const handle = (event: Event): void => {
    const detail: Partial<OwnerInboxChangedDetail> | undefined =
      event instanceof CustomEvent ? event.detail : undefined
    if (detail?.hostId && detail.change && normalizeExecutionHostId(detail.hostId) === hostId) {
      listener(detail.change)
    }
  }
  window.addEventListener(OWNER_INBOX_CHANGED_EVENT, handle)
  return () => window.removeEventListener(OWNER_INBOX_CHANGED_EVENT, handle)
}

const OWNER_INBOX_STREAM_CAME_BACK_EVENT = 'orca:owner-inbox-stream-came-back'

/** A paired server's event stream came back after changes were lost, though the server stayed listed. */
export function emitOwnerInboxStreamCameBackWindowEvent(hostId: ExecutionHostId): void {
  window.dispatchEvent(
    new CustomEvent<{ hostId: ExecutionHostId }>(OWNER_INBOX_STREAM_CAME_BACK_EVENT, {
      detail: { hostId }
    })
  )
}

/** Hears that one host's event stream came back, so what was read before it may be behind. */
export function onOwnerInboxStreamCameBack(
  listener: () => void,
  hostId: ExecutionHostId
): () => void {
  const handle = (event: Event): void => {
    const detail: Partial<{ hostId: ExecutionHostId }> | undefined =
      event instanceof CustomEvent ? event.detail : undefined
    if (detail?.hostId && normalizeExecutionHostId(detail.hostId) === hostId) {
      listener()
    }
  }
  window.addEventListener(OWNER_INBOX_STREAM_CAME_BACK_EVENT, handle)
  return () => window.removeEventListener(OWNER_INBOX_STREAM_CAME_BACK_EVENT, handle)
}
