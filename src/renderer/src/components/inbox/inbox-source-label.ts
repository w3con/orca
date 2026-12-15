import type { AppState } from '@/store/types'
import { getIntlLocale } from '@/i18n/i18n'
import type { Bot } from '../../../../shared/bot-types'
import { findWorktreeById, type WorktreeLookupState } from '@/store/github/refresh/worktree-refresh'
import { selectFolderWorkspaceOnHost } from '@/store/folder-workspaces/folder-workspace-record-index'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { getActivityThreadWorkspaceTitle } from '@/lib/workspace/activity/activity-thread-display'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { getWorktreePathBasenameFromId } from '../../../../shared/worktree/id'
import type { Translate } from '@/i18n/use-translate'
import { selectExecutionHostDisplayLabel } from '@/runtime/hosts/display/execution-host-display-label'
import {
  inboxSourceKey,
  parseInboxSourceKey
} from '../../../../shared/owner-inbox/inbox-source-key'
import { inboxEntrySessionId, type FeedSource, type InboxPlace } from './all-owner-feed-items'

const LOCAL = LOCAL_EXECUTION_HOST_ID
const workspaceKey = (id: string): string =>
  inboxSourceKey({ kind: 'workspace', id, hostId: LOCAL })

type SessionRef = Pick<OwnerInboxEntry, 'paneKey' | 'orcaSessionId'>

/** What naming a place reads of the store. */
export type InboxPlaceState = WorktreeLookupState &
  Pick<AppState, 'projectGroups' | 'folderWorkspaces'>

/** The store's fields a place's name comes from, for a shallow-compared selection. */
export function pickInboxPlaceState(state: AppState): InboxPlaceState {
  return {
    repos: state.repos,
    worktreesByRepo: selectWorktreesByRepo(state),
    folderWorkspaces: selectFolderWorkspaces(state),
    projectGroups: state.projectGroups,
    activeWorktreeId: state.activeWorktreeId,
    activeWorkspaceExecutionHostId: state.activeWorkspaceExecutionHostId
  }
}

function groupOf(state: Pick<AppState, 'projectGroups'>, groupId: string | null | undefined) {
  return groupId ? state.projectGroups.find((entry) => entry.id === groupId) : undefined
}

function withGroup(
  state: Pick<AppState, 'projectGroups'>,
  groupId: string | null | undefined,
  name: string
): string {
  const groupName = groupOf(state, groupId)?.name.trim()
  return groupName && groupName !== name ? `${groupName} / ${name}` : name
}

/** The project registered on `hostId`, or this computer's (undefined) when its id is on several: a repo id may be
 *  registered on several hosts. */
function repoOnHost(state: Pick<AppState, 'repos'>, repoId: string, hostId?: ExecutionHostId) {
  const rows = state.repos.filter((repo) => repo.id === repoId)
  if (hostId) {
    return rows.find((repo) => getRepoExecutionHostId(repo) === hostId) ?? null
  }
  return rows.length <= 1
    ? (rows[0] ?? null)
    : (rows.find((repo) => getRepoExecutionHostId(repo) === LOCAL) ?? null)
}

/** A grouped project's Group level is its group; an ungrouped project's is the project itself. */
function placeOf(
  state: Pick<AppState, 'projectGroups'>,
  groupId: string | null | undefined,
  project: FeedSource,
  workspace: FeedSource
): InboxPlace {
  const group = groupOf(state, groupId)
  return {
    group: group
      ? {
          key: inboxSourceKey({ kind: 'group', id: group.id, hostId: LOCAL }),
          label: group.name.trim() || project.label
        }
      : project,
    project,
    workspace
  }
}

/** Names a workspace at each level by its project (and group), so renaming either renames the label. `hostId`
 *  picks a paired server's own among workspaces of the same id. */
export function selectInboxPlace(
  state: InboxPlaceState,
  worktreeId: string,
  hostId?: ExecutionHostId
): InboxPlace | null {
  const scope = parseWorkspaceKey(worktreeId)
  if (scope?.type === 'folder') {
    const folder = selectFolderWorkspaceOnHost(state, scope.folderWorkspaceId, hostId ?? LOCAL)
    if (!folder) {
      return null
    }
    const label = withGroup(state, folder.projectGroupId, folder.name)
    return placeOf(
      state,
      folder.projectGroupId,
      { key: inboxSourceKey({ kind: 'folder', id: folder.id, hostId: LOCAL }), label },
      { key: workspaceKey(worktreeId), label }
    )
  }
  const worktree = findWorktreeById(state, worktreeId, hostId ?? LOCAL)
  if (!worktree) {
    return null
  }
  const repo = repoOnHost(state, worktree.repoId, hostId)
  if (!repo) {
    const only = {
      key: workspaceKey(worktreeId),
      label: getActivityThreadWorkspaceTitle(worktree)
    }
    return { group: only, project: only, workspace: only }
  }
  const project = withGroup(state, repo.projectGroupId, repo.displayName)
  return placeOf(
    state,
    repo.projectGroupId,
    { key: inboxSourceKey({ kind: 'repo', id: repo.id, hostId: LOCAL }), label: project },
    {
      key: workspaceKey(worktreeId),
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
  const ref = parseInboxSourceKey(key)
  switch (ref?.kind) {
    case 'group':
      return groupOf(state, ref.id)?.name.trim() || null
    case 'repo': {
      const repo = repoOnHost(state, ref.id, ref.hostId === LOCAL ? undefined : ref.hostId)
      return repo ? withGroup(state, repo.projectGroupId, repo.displayName) : null
    }
    case 'folder': {
      const folder = selectFolderWorkspaceOnHost(state, ref.id, ref.hostId)
      return folder ? withGroup(state, folder.projectGroupId, folder.name) : null
    }
    case 'workspace':
      return (
        selectInboxPlace(state, ref.id, ref.hostId === LOCAL ? undefined : ref.hostId)?.workspace
          .label ?? null
      )
    case 'bot':
      return bots.find((bot) => bot.id === ref.id && bot.hostId === ref.hostId)?.name ?? null
    // A session's label is unknown here; a workspace-less source, or a key no Inbox writes, has none.
    case 'session':
    case 'none':
    case undefined:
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
  const ref = parseInboxSourceKey(key)
  const label =
    selectInboxSourceKeyLabel(state, bots, key) ??
    (ref?.kind === 'none'
      ? words.noWorkspace
      : ref?.kind === 'workspace'
        ? (getWorktreePathBasenameFromId(ref.id) ?? words.noWorkspace)
        : ref?.kind === 'session'
          ? words.session
          : words.unknown)
  const hostId = ref && ref.kind !== 'session' ? ref.hostId : LOCAL
  return hostId !== LOCAL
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
  const chatId = inboxEntrySessionId(session)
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

/** Names the session an entry came from by its tab in its workspace on `hostId`, as the tab bar shows it;
 *  `tabs`: that workspace's tabs here. */
export function inboxSessionName(
  state: WorktreeLookupState,
  tabs: readonly Tab[] | undefined,
  entry: Pick<OwnerInboxEntry, 'worktreeId' | 'paneKey' | 'orcaSessionId'>,
  hostId: ExecutionHostId
): string | null {
  const { worktreeId } = entry
  // A server's workspace this window doesn't hold has no tab here, whatever a local one of that id shows.
  if (
    !worktreeId ||
    !tabs ||
    (hostId !== LOCAL_EXECUTION_HOST_ID && !findWorktreeById(state, worktreeId, hostId))
  ) {
    return null
  }
  return sessionTabTitle(tabs, entry, hostId)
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
