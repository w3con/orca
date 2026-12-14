import type { AppState } from '@/store/types'
import { getIntlLocale } from '@/i18n/i18n'
import type { Bot } from '../../../../shared/bot-types'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { getActivityThreadWorkspaceTitle } from '@/lib/workspace/activity/activity-thread-display'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import {
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import type { Translate } from '@/i18n/use-translate'
import { selectExecutionHostDisplayLabel } from '@/runtime/hosts/display/execution-host-display-label'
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
  bots: readonly Pick<Bot, 'id' | 'name' | 'hostId'>[],
  key: string
): string | null {
  // A paired server's place and bot keys carry its host after a NUL.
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
    case 'bot': {
      const host = normalizeExecutionHostId(hostId) ?? LOCAL_EXECUTION_HOST_ID
      return bots.find((bot) => bot.id === id && bot.hostId === host)?.name ?? null
    }
    default:
      return null
  }
}

/** Words for a hidden source Orca can no longer name. */
export type InboxAbsentSourceWords = { noWorkspace: string; session: string; unknown: string }

/** A hidden source the feed holds nothing of, named as the feed names it, a paired server's with that server's name. */
export function selectInboxAbsentSourceLabel(
  state: AppState,
  bots: readonly Pick<Bot, 'id' | 'name' | 'hostId'>[],
  key: string,
  words: InboxAbsentSourceWords,
  t?: Translate
): string {
  const [plain, rawHost] = key.split('\0')
  const kind = plain.slice(0, plain.indexOf(':'))
  const label =
    selectInboxSourceKeyLabel(state, bots, key) ??
    (plain === 'none'
      ? words.noWorkspace
      : kind === 'workspace'
        ? (getWorktreePathBasenameFromId(plain.slice(kind.length + 1)) ?? words.noWorkspace)
        : kind === 'session'
          ? words.session
          : words.unknown)
  const hostId = normalizeExecutionHostId(rawHost)
  return hostId && hostId !== LOCAL_EXECUTION_HOST_ID
    ? `${label} · ${selectExecutionHostDisplayLabel(state, hostId, { t })}`
    : label
}

/** The title of the tab that holds the session, or null once that tab is closed. A tab another host owns is
 *  never it. */
function sessionTabTitle(
  tabs: readonly Tab[],
  session: SessionRef,
  hostId: ExecutionHostId
): string | null {
  const chatId = boardEntrySessionId(session)
  const terminalTabId = session.paneKey ? parsePaneKey(session.paneKey)?.tabId : null
  const remote = hostId !== LOCAL_EXECUTION_HOST_ID
  const tab = tabs.find(
    (candidate) =>
      (!remote || !candidate.executionHostId || candidate.executionHostId === hostId) &&
      (isStructuredTab(candidate)
        ? candidate.entityId === chatId
        : candidate.contentType === 'terminal' && candidate.entityId === terminalTabId)
  )
  return tab ? (tab.customLabel ?? tab.label) : null
}

/** Names the session an entry came from by its tab in its workspace on `hostId`, as the tab bar shows it. */
export function selectInboxSessionName(
  state: AppState,
  entry: Pick<SessionBoardEntry, 'worktreeId' | 'paneKey' | 'orcaSessionId'>,
  hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): string | null {
  const { worktreeId } = entry
  // A server's workspace this window doesn't hold has no tab here, whatever a local one of that id shows.
  if (
    !worktreeId ||
    (hostId !== LOCAL_EXECUTION_HOST_ID && !findWorktreeById(state, worktreeId, hostId))
  ) {
    return null
  }
  const tabs = state.unifiedTabsByWorktree[worktreeId]
  return tabs ? sessionTabTitle(tabs, entry, hostId) : null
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
