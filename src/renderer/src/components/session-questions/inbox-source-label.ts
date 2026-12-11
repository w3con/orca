import type { AppState } from '@/store/types'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { getActivityThreadWorkspaceTitle } from '@/lib/workspace/activity/activity-thread-display'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'

function withGroup(state: AppState, groupId: string | null | undefined, name: string): string {
  const group = groupId ? state.projectGroups.find((entry) => entry.id === groupId) : undefined
  const groupName = group?.name.trim()
  return groupName && groupName !== name ? `${groupName} / ${name}` : name
}

/** Names an Inbox source by its project (and group), so renaming either renames the label. */
export function selectInboxSourceLabel(state: AppState, worktreeId: string): string | null {
  const scope = parseWorkspaceKey(worktreeId)
  if (scope?.type === 'folder') {
    const folder = selectFolderWorkspaces(state).find(
      (entry) => entry.id === scope.folderWorkspaceId
    )
    return folder ? withGroup(state, folder.projectGroupId, folder.name) : null
  }
  const worktree = findWorktreeById(state, worktreeId)
  if (!worktree) {
    return null
  }
  const repo = state.repos.find((entry) => entry.id === worktree.repoId)
  if (!repo) {
    return getActivityThreadWorkspaceTitle(worktree)
  }
  const project = withGroup(state, repo.projectGroupId, repo.displayName)
  // Linked worktrees of one project would otherwise share a label.
  return worktree.isMainWorktree
    ? project
    : `${project} · ${getActivityThreadWorkspaceTitle(worktree)}`
}
