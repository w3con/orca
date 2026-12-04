import {
  normalizeExecutionHostId,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import type { SessionBoardChange } from '../../../shared/session-board/session-board-entry'

const SESSION_BOARD_CHANGED_EVENT = 'orca:session-board-changed'

type SessionBoardChangedDetail = { hostId: ExecutionHostId; change: SessionBoardChange }

export function emitSessionBoardChangedWindowEvent(
  hostId: ExecutionHostId,
  change: SessionBoardChange
): void {
  window.dispatchEvent(
    new CustomEvent<SessionBoardChangedDetail>(SESSION_BOARD_CHANGED_EVENT, {
      detail: { hostId, change }
    })
  )
}

/** Hears one host's changes to what agent sessions keep for their owner. */
export function onSessionBoardChanged(
  listener: (change: SessionBoardChange) => void,
  hostId: ExecutionHostId
): () => void {
  const handle = (event: Event): void => {
    const detail: Partial<SessionBoardChangedDetail> | undefined =
      event instanceof CustomEvent ? event.detail : undefined
    if (detail?.hostId && detail.change && normalizeExecutionHostId(detail.hostId) === hostId) {
      listener(detail.change)
    }
  }
  window.addEventListener(SESSION_BOARD_CHANGED_EVENT, handle)
  return () => window.removeEventListener(SESSION_BOARD_CHANGED_EVENT, handle)
}
