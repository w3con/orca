// The text of an Inbox source key. Keys are kept in the owner's hidden-source filter, so a key's text never
// changes: a paired server's source carries its host after a NUL, this computer's none.
import {
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  type ExecutionHostId
} from '../execution-host/execution-host'

/** What an Inbox source key names: a place or bot on a host, a workspace-less entry, or one agent chat. */
export type InboxSourceRef =
  | { kind: HostedKind; id: string; hostId: ExecutionHostId }
  | { kind: 'none'; hostId: ExecutionHostId }
  | { kind: 'session'; id: string }

const HOSTED_KINDS = ['group', 'repo', 'folder', 'workspace', 'bot'] as const
type HostedKind = (typeof HOSTED_KINDS)[number]
const isHostedKind = (kind: string): kind is HostedKind =>
  HOSTED_KINDS.some((known) => known === kind)
const NONE = 'none'
const SESSION = 'session'

export function inboxSourceKey(ref: InboxSourceRef): string {
  if (ref.kind === SESSION) {
    return `${SESSION}:${ref.id}`
  }
  const plain = ref.kind === NONE ? NONE : `${ref.kind}:${ref.id}`
  return ref.hostId === LOCAL_EXECUTION_HOST_ID ? plain : `${plain}\0${ref.hostId}`
}

/** The source a key names, or null for a key no Inbox writes. */
export function parseInboxSourceKey(key: string): InboxSourceRef | null {
  const cut = key.indexOf('\0')
  const plain = cut === -1 ? key : key.slice(0, cut)
  const hostId = cut === -1 ? LOCAL_EXECUTION_HOST_ID : normalizeExecutionHostId(key.slice(cut + 1))
  if (hostId === null) {
    return null
  }
  if (plain === NONE) {
    return { kind: NONE, hostId }
  }
  const split = plain.indexOf(':')
  const kind = plain.slice(0, split)
  const id = plain.slice(split + 1)
  if (split <= 0 || !id) {
    return null
  }
  if (kind === SESSION) {
    return cut === -1 ? { kind: SESSION, id } : null
  }
  return isHostedKind(kind) ? { kind, id, hostId } : null
}

/** The same source on `hostId`: a chat is one source wherever it runs, and a group is the owner's own, so
 *  their keys stay. */
export function inboxSourceKeyOnHost(key: string, hostId: ExecutionHostId): string {
  const ref = parseInboxSourceKey(key)
  return ref && ref.kind !== SESSION && ref.kind !== 'group'
    ? inboxSourceKey({ ...ref, hostId })
    : key
}
