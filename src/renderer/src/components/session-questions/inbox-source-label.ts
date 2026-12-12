import type { AppState } from '@/store/types'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { getActivityThreadWorkspaceTitle } from '@/lib/workspace/activity/activity-thread-display'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  boardEntrySessionId,
  workspaceSourceKey,
  type FeedSource,
  type InboxPlace
} from './all-owner-feed-items'

type SessionRef = Pick<SessionBoardEntry, 'paneKey' | 'orcaSessionId'>

function groupOf(state: AppState, groupId: string | null | undefined) {
  return groupId ? state.projectGroups.find((entry) => entry.id === groupId) : undefined
}

function withGroup(state: AppState, groupId: string | null | undefined, name: string): string {
  const groupName = groupOf(state, groupId)?.name.trim()
  return groupName && groupName !== name ? `${groupName} / ${name}` : name
}

/** A grouped project's Group level is its group; an ungrouped project's is the project itself. */
function placeOf(
  state: AppState,
  groupId: string | null | undefined,
  project: FeedSource,
  workspace: FeedSource
): InboxPlace {
  const group = groupOf(state, groupId)
  return {
    group: group
      ? { key: `group:${group.id}`, label: group.name.trim() || project.label }
      : project,
    project,
    workspace
  }
}

/** Names a workspace at each level by its project (and group), so renaming either renames the label. */
export function selectInboxPlace(state: AppState, worktreeId: string): InboxPlace | null {
  const scope = parseWorkspaceKey(worktreeId)
  if (scope?.type === 'folder') {
    const folder = selectFolderWorkspaces(state).find(
      (entry) => entry.id === scope.folderWorkspaceId
    )
    if (!folder) {
      return null
    }
    const label = withGroup(state, folder.projectGroupId, folder.name)
    return placeOf(
      state,
      folder.projectGroupId,
      { key: `folder:${folder.id}`, label },
      { key: workspaceSourceKey(worktreeId), label }
    )
  }
  const worktree = findWorktreeById(state, worktreeId)
  if (!worktree) {
    return null
  }
  const repo = state.repos.find((entry) => entry.id === worktree.repoId)
  if (!repo) {
    const only = {
      key: workspaceSourceKey(worktreeId),
      label: getActivityThreadWorkspaceTitle(worktree)
    }
    return { group: only, project: only, workspace: only }
  }
  const project = withGroup(state, repo.projectGroupId, repo.displayName)
  return placeOf(
    state,
    repo.projectGroupId,
    { key: `repo:${repo.id}`, label: project },
    {
      key: workspaceSourceKey(worktreeId),
      // Linked worktrees of one project would otherwise share a label.
      label: worktree.isMainWorktree
        ? project
        : `${project} · ${getActivityThreadWorkspaceTitle(worktree)}`
    }
  )
}

/** The title of the tab that holds the session, or null once that tab is closed. */
function sessionTabTitle(tabs: readonly Tab[], session: SessionRef): string | null {
  const chatId = boardEntrySessionId(session)
  const terminalTabId = session.paneKey ? parsePaneKey(session.paneKey)?.tabId : null
  const tab = tabs.find((candidate) =>
    isStructuredTab(candidate)
      ? candidate.entityId === chatId
      : candidate.contentType === 'terminal' && candidate.entityId === terminalTabId
  )
  return tab ? (tab.customLabel ?? tab.label) : null
}

/** Names the session an entry came from by its tab in its workspace, as the tab bar shows it. */
export function selectInboxSessionName(
  state: AppState,
  entry: Pick<SessionBoardEntry, 'worktreeId' | 'paneKey' | 'orcaSessionId'>
): string | null {
  const tabs = entry.worktreeId ? state.unifiedTabsByWorktree[entry.worktreeId] : undefined
  return tabs ? sessionTabTitle(tabs, entry) : null
}
