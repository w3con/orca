import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { ownBotHost } from '@/lib/bot-hosts'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'

const call = <T>(method: string, params: unknown): Promise<T> =>
  callRuntimeRpc<T>(ownBotHost().target, method, params)

export const markNoteRead = (id: string): Promise<OwnerInboxEntry> =>
  call<{ note: OwnerInboxEntry }>('inbox.owner.markNoteRead', { id }).then((result) => result.note)

/** Reads the unread notes among `ids`; returns the notes it read. */
export const markNotesRead = (ids: readonly string[]): Promise<readonly OwnerInboxEntry[]> =>
  call<{ notes: OwnerInboxEntry[] }>('inbox.owner.markRead', { ids: [...ids] }).then(
    (result) => result.notes
  )

/** `revision`: the wording of the question the owner read; the host refuses it once the agent changed it. */
export const answerQuestion = (
  id: string,
  revision: number,
  text: string
): Promise<OwnerInboxEntry> =>
  call<{ question: OwnerInboxEntry }>('inbox.owner.answer', { id, revision, text }).then(
    (result) => result.question
  )

export const dismissQuestion = (id: string, revision: number): Promise<OwnerInboxEntry> =>
  call<{ question: OwnerInboxEntry }>('inbox.owner.dismiss', { id, revision }).then(
    (result) => result.question
  )

/** Why the host kept a question open on an owner's answer or archive, when it says. */
export function questionRefusalCode(
  failure: unknown
): 'question_changed' | 'asker_unavailable' | null {
  const code =
    typeof failure === 'object' && failure !== null && 'code' in failure ? failure.code : null
  return code === 'question_changed' || code === 'asker_unavailable' ? code : null
}

/** Deletes archived entries from the Inbox; the host refuses to delete an open one. */
export const deleteArchivedEntries = (ids: readonly string[]): Promise<void> =>
  call<{ deleted: number }>('inbox.owner.delete', { ids: [...ids] }).then(() => undefined)
