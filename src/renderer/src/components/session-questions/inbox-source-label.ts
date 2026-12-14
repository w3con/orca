import type { AppState } from '@/store/types'
import { getIntlLocale } from '@/i18n/i18n'
import type { Bot } from '../../../../shared/bot-types'
import {
  hiddenInboxSources,
  type InboxSourceFilter
} from '../../../../shared/session-board/inbox-source-filter'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { getActivityThreadWorkspaceTitle } from '@/lib/workspace/activity/activity-thread-display'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  normalizeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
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

/** Names a workspace at each level by its project (and group), so renaming either renames the label. `hostId`
 *  picks a paired server's own among workspaces of the same id. */
export function selectInboxPlace(
  state: AppState,
  worktreeId: string,
  hostId?: ExecutionHostId
): InboxPlace | null {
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
  const worktree = findWorktreeById(state, worktreeId, hostId)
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

/**
 * The label of a hidden source the feed may not hold now, or null when Orca no longer knows it. A session
 * is not looked up: its label is unknown here, so the caller treats it as still possible.
 */
export function selectInboxSourceKeyLabel(
  state: AppState,
  bots: readonly Pick<Bot, 'id' | 'name'>[],
  key: string
): string | null {
  // A paired server's place keys carry its host after a NUL.
  const [plain, hostId] = key.split('\0')
  const split = plain.indexOf(':')
  const kind = plain.slice(0, split)
  const id = plain.slice(split + 1)
  switch (kind) {
    case 'group':
      return groupOf(state, id)?.name.trim() || null
    case 'repo': {
      const repo = state.repos.find((entry) => entry.id === id)
      return repo ? withGroup(state, repo.projectGroupId, repo.displayName) : null
    }
    case 'folder': {
      const folder = selectFolderWorkspaces(state).find((entry) => entry.id === id)
      return folder ? withGroup(state, folder.projectGroupId, folder.name) : null
    }
    case 'workspace':
      return (
        selectInboxPlace(state, id, normalizeExecutionHostId(hostId) ?? undefined)?.workspace
          .label ?? null
      )
    case 'bot':
      return bots.find((bot) => bot.id === id)?.name ?? null
    default:
      return null
  }
}

/** Whether a source hidden at the filter's level could hold anything: one Orca no longer knows can't. */
export function selectInboxHidesKnownSource(
  state: AppState,
  bots: readonly Pick<Bot, 'id' | 'name'>[],
  filter: InboxSourceFilter
): boolean {
  return [...hiddenInboxSources(filter)].some(
    (key) => key.startsWith('session:') || selectInboxSourceKeyLabel(state, bots, key) !== null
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

const startFormats = new Map<string, Intl.DateTimeFormat>()

/** When a chat started, short, such as "Nov 20, 3:56 PM": enough to tell one agent's chats apart. */
export function inboxStartLabel(at: number): string {
  const locale = getIntlLocale()
  let format = startFormats.get(locale)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    })
    startFormats.set(locale, format)
  }
  return format.format(at)
}
