import { useCallback } from 'react'
import { useAppStore } from '@/store'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { chatPaneKeySessionId } from '../../../../shared/agent-session/view/chat-pane-address'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'

type SessionRef = Pick<SessionBoardEntry, 'paneKey' | 'orcaSessionId'>

/** The title of the tab that holds the session, or null once that tab is closed. */
function sessionTabTitle(tabs: readonly Tab[], session: SessionRef): string | null {
  const chatId =
    session.orcaSessionId ?? (session.paneKey ? chatPaneKeySessionId(session.paneKey) : null)
  const terminalTabId = session.paneKey ? parsePaneKey(session.paneKey)?.tabId : null
  const tab = tabs.find((candidate) =>
    isStructuredTab(candidate)
      ? candidate.entityId === chatId
      : candidate.contentType === 'terminal' && candidate.entityId === terminalTabId
  )
  return tab ? (tab.customLabel ?? tab.label) : null
}

const NO_TABS: readonly Tab[] = []

/** Names the session an entry came from by its tab in the workspace, as the tab bar shows it. */
export function useSessionNames(worktreeId: string | null): (session: SessionRef) => string | null {
  const tabs = useAppStore((state) =>
    worktreeId ? (state.unifiedTabsByWorktree[worktreeId] ?? NO_TABS) : NO_TABS
  )
  return useCallback((session) => sessionTabTitle(tabs, session), [tabs])
}
