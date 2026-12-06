import { useCallback, useEffect, useState } from 'react'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { onSessionBoardChanged } from '@/lib/session-board-changed-window-event'
import { selectFocusedTab, useChatRuntimeTarget } from '@/lib/focused-chat-workers'
import { useWorktreeGitOwnerTarget } from '../right-sidebar/source-control/sync/worktree-git-owner-target'
import { isTerminalLeafId, makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  SessionBoardEntry,
  SessionBoardOwnerList
} from '../../../../shared/session-board/session-board-entry'

type FocusedSession = { paneKey: string | null; orcaSessionId: string | null }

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

export type FocusedSessionQuestions = {
  target: RuntimeClientTarget | null
  questions: readonly SessionBoardEntry[]
  replace: (entry: SessionBoardEntry) => void
}

/** The focused terminal pane's or chat's questions, read from the runtime that owns the workspace. */
export function useFocusedSessionQuestions(): FocusedSessionQuestions {
  const worktreeId = useAppStore((state) => state.activeWorktreeId)
  const paneKey = useAppStore((state) => focusedSession(state).paneKey)
  const orcaSessionId = useAppStore((state) => focusedSession(state).orcaSessionId)
  const chatTab = useAppStore((state) => {
    const tab = selectFocusedTab(state, state.activeWorktreeId)
    return tab && isStructuredTab(tab) ? tab : null
  })
  const chatTarget = useChatRuntimeTarget(chatTab)
  const workspaceTarget = useWorktreeGitOwnerTarget(worktreeId)
  const target =
    worktreeId && (paneKey || orcaSessionId) ? (chatTab ? chatTarget : workspaceTarget) : null
  const [read, setRead] = useState<{ key: string; questions: readonly SessionBoardEntry[] }>({
    key: '',
    questions: []
  })
  const key = `${target ? getRuntimeTargetHostId(target) : ''}|${worktreeId}|${paneKey}|${orcaSessionId}`

  useEffect(() => {
    if (!target || !worktreeId) {
      return
    }
    let live = true
    const load = (): void => {
      void callRuntimeRpc<SessionBoardOwnerList>(
        target,
        'board.owner.list',
        {
          worktreeId,
          ...(paneKey ? { paneKey } : {}),
          ...(orcaSessionId ? { orcaSessionId } : {})
        },
        { background: true }
      )
        .then(
          (result) =>
            live &&
            setRead({ key, questions: result.feed.filter((entry) => entry.kind === 'question') })
        )
        .catch((error) => console.warn('Failed to read session questions:', error))
    }
    load()
    const stop = onSessionBoardChanged((change) => {
      if (
        change.worktreeId === worktreeId ||
        (paneKey !== null && change.paneKey === paneKey) ||
        (orcaSessionId !== null && change.orcaSessionId === orcaSessionId)
      ) {
        load()
      }
    }, getRuntimeTargetHostId(target))
    return () => {
      live = false
      stop()
    }
  }, [target, worktreeId, paneKey, orcaSessionId, key])

  const replace = useCallback(
    (entry: SessionBoardEntry) =>
      setRead((previous) => ({
        ...previous,
        questions: previous.questions.flatMap((held) =>
          held.id !== entry.id ? [held] : entry.state === 'open' ? [entry] : []
        )
      })),
    []
  )
  return {
    target,
    questions: target && read.key === key ? read.questions : [],
    replace
  }
}
