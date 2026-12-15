// The chats inbox entries came from, as `inbox.owner.list` names them: each session's chat root after a
// /clear, and each chat's name and start, so the Inbox tells one agent's chats apart.
import { isOrcaSessionId } from '../../../../../shared/agent-session/identity/orca-session-address'
import type {
  OwnerInboxChat,
  OwnerInboxEntry
} from '../../../../../shared/owner-inbox/owner-inbox-entry'
import { createCanonicalOrcaSessionResolver } from '../../../orchestration/addressing/session-lineage/canonical-orca-session-id'
import { readAgentSessionRecordStore } from '../../../orchestration/addressing/session-lineage/structured-session-lineage'

/** Read only while the chat host runs; nothing is known of chats until then, and its start has every
 *  Inbox read again. */
export function ownerInboxChatsOf(entries: readonly Pick<OwnerInboxEntry, 'orcaSessionId'>[]): {
  chatRoots: Record<string, string>
  chats: Record<string, OwnerInboxChat>
} {
  const sessions = new Set(
    entries.flatMap(({ orcaSessionId }) =>
      orcaSessionId && isOrcaSessionId(orcaSessionId) ? [orcaSessionId] : []
    )
  )
  const chatRoots: Record<string, string> = {}
  const chats: Record<string, OwnerInboxChat> = {}
  const records = sessions.size > 0 ? readAgentSessionRecordStore() : null
  if (!records) {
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
        startedAt: record.createdAt,
        agent: record.provider,
        ...(record.options?.model ? { model: record.options.model } : {})
      }
    }
  }
  return { chatRoots, chats }
}
