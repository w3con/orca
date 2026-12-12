// The chats board entries came from, as `board.owner.list` names them: each session's chat root after a
// /clear, and each chat's name and start, so the Inbox tells one agent's chats apart.
import { isOrcaSessionId } from '../../../../../shared/agent-session/identity/orca-session-address'
import type {
  SessionBoardChat,
  SessionBoardEntry
} from '../../../../../shared/session-board/session-board-entry'
import { createCanonicalOrcaSessionResolver } from '../../../orchestration/addressing/session-lineage/canonical-orca-session-id'
import { readAgentSessionRecordStore } from '../../../orchestration/addressing/session-lineage/structured-session-lineage'
import type { RpcContext } from '../../core'

const ANY_WORKSPACE = { worktreeId: null, paneKey: null, orcaSessionId: null }

// One chat-host start per runtime for chat roots; a failed start is retried on the next read.
const hostStartsForRoots = new WeakMap<object, Promise<void>>()

/** Read again once the chat host is up; nothing is known of chats until then. */
export function sessionBoardChatsOf(
  context: RpcContext,
  entries: readonly SessionBoardEntry[]
): { chatRoots: Record<string, string>; chats: Record<string, SessionBoardChat> } {
  const sessions = new Set(
    entries.flatMap(({ orcaSessionId }) =>
      orcaSessionId && isOrcaSessionId(orcaSessionId) ? [orcaSessionId] : []
    )
  )
  const chatRoots: Record<string, string> = {}
  const chats: Record<string, SessionBoardChat> = {}
  if (sessions.size === 0) {
    return { chatRoots, chats }
  }
  const records = readAgentSessionRecordStore()
  if (!records) {
    const { runtime } = context
    if (!hostStartsForRoots.has(runtime)) {
      hostStartsForRoots.set(
        runtime,
        runtime.ensureStructuredAgentSessionHost().then(
          () => runtime.notifySessionBoardChanged(ANY_WORKSPACE),
          () => {
            hostStartsForRoots.delete(runtime)
          }
        )
      )
    }
    return { chatRoots, chats }
  }
  const rootOf = createCanonicalOrcaSessionResolver(records)
  for (const session of sessions) {
    const chatRoot = rootOf(session)
    if (chatRoot !== session) {
      chatRoots[session] = chatRoot
    }
    const record = chats[chatRoot] ? null : records.getRecord(chatRoot)
    if (record) {
      chats[chatRoot] = {
        name: record.conversationName?.trim() || null,
        startedAt: record.createdAt
      }
    }
  }
  return { chatRoots, chats }
}
