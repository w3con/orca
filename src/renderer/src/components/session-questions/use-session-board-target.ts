import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { selectFocusedTab, useChatRuntimeTarget } from '@/lib/focused-chat-workers'
import { useWorktreeGitOwnerTarget } from '../right-sidebar/source-control/sync/worktree-git-owner-target'
import { isTerminalLeafId, makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type FocusedSession = { paneKey: string | null; orcaSessionId: string | null }

function focusedSession(state: AppState): FocusedSession {
  const tab = selectFocusedTab(state, state.activeWorktreeId)
  if (!tab) {
    return { paneKey: null, orcaSessionId: null }
  }
  if (isStructuredTab(tab)) {
    return { paneKey: null, orcaSessionId: tab.entityId }
  }
  const leafId =
    tab.contentType === 'terminal' ? state.terminalLayoutsByTabId[tab.entityId]?.activeLeafId : null
  return {
    paneKey: leafId && isTerminalLeafId(leafId) ? makePaneKey(tab.entityId, leafId) : null,
    orcaSessionId: null
  }
}

export type SessionBoardTarget = {
  worktreeId: string | null
  /** The runtime that owns the workspace's board; null while no workspace is read. */
  target: RuntimeClientTarget | null
  focus: FocusedSession
}

/** The active workspace, the agent session in its focused tab, and the runtime the board is read from. */
export function useSessionBoardTarget(enabled = true): SessionBoardTarget {
  const worktreeId = useAppStore((state) => (enabled ? state.activeWorktreeId : null))
  const paneKey = useAppStore((state) => focusedSession(state).paneKey)
  const orcaSessionId = useAppStore((state) => focusedSession(state).orcaSessionId)
  const chatTab = useAppStore((state) => {
    const tab = selectFocusedTab(state, state.activeWorktreeId)
    return tab && isStructuredTab(tab) ? tab : null
  })
  const chatTarget = useChatRuntimeTarget(chatTab)
  const workspaceTarget = useWorktreeGitOwnerTarget(worktreeId)
  return {
    worktreeId,
    target: worktreeId ? (chatTab ? chatTarget : workspaceTarget) : null,
    focus: { paneKey, orcaSessionId }
  }
}
