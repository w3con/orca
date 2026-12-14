import { useCallback, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'

export const markNoteRead = (target: RuntimeClientTarget, id: string): Promise<SessionBoardEntry> =>
  callRuntimeRpc<{ note: SessionBoardEntry }>(target, 'notes.owner.markRead', { id }).then(
    (result) => result.note
  )

/** Reads the unread notes among `ids`; returns the notes it read. */
export const markNotesRead = (
  target: RuntimeClientTarget,
  ids: readonly string[]
): Promise<readonly SessionBoardEntry[]> =>
  callRuntimeRpc<{ notes: SessionBoardEntry[] }>(target, 'board.owner.markRead', {
    ids: [...ids]
  }).then((result) => result.notes)

export const answerQuestion = (
  target: RuntimeClientTarget,
  id: string,
  text: string
): Promise<SessionBoardEntry> =>
  callRuntimeRpc<{ question: SessionBoardEntry }>(target, 'questions.owner.answer', {
    id,
    text
  }).then((result) => result.question)

export const dismissQuestion = (
  target: RuntimeClientTarget,
  id: string
): Promise<SessionBoardEntry> =>
  callRuntimeRpc<{ question: SessionBoardEntry }>(target, 'questions.owner.dismiss', { id }).then(
    (result) => result.question
  )

/** Deletes archived entries from the Inbox; the host refuses to delete an open one. */
export const deleteArchivedEntries = (
  target: RuntimeClientTarget,
  ids: readonly string[]
): Promise<void> =>
  callRuntimeRpc<{ deleted: number }>(target, 'board.owner.delete', { ids: [...ids] }).then(
    () => undefined
  )

/** One owner action at a time: `doing` names the one running, its refusal kept to show inline. */
export function useOwnerAction<Name extends string, Result = SessionBoardEntry>(
  onSettled: (result: Result) => void
): {
  doing: Name | null
  error: string | null
  run: (name: Name, action: () => Promise<Result>) => void
} {
  const [doing, setDoing] = useState<Name | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(
    (name: Name, action: () => Promise<Result>) => {
      setDoing(name)
      setError(null)
      action()
        .then(onSettled)
        .catch((failure: unknown) =>
          setError(failure instanceof Error ? failure.message : String(failure))
        )
        .finally(() => setDoing(null))
    },
    [onSettled]
  )
  return { doing, error, run }
}
