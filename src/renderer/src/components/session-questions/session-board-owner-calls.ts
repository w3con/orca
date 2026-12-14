import { useCallback, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { SessionBoardHost } from './session-board-hosts'
import type { BoardFeedItem } from './all-owner-feed-items'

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

/** A board host and the ids of its own entries to act on. */
export type BoardHostIds = { host: SessionBoardHost; ids: string[] }

/** Board items' entry ids by the host whose board holds them, in the order hosts first appear. */
export function groupByBoardHost(
  items: readonly Pick<BoardFeedItem, 'host' | 'entry'>[]
): BoardHostIds[] {
  const groups = new Map<string, BoardHostIds>()
  for (const { host, entry } of items) {
    const group = groups.get(host.hostId) ?? { host, ids: [] }
    group.ids.push(entry.id)
    groups.set(host.hostId, group)
  }
  return [...groups.values()]
}

export type BoardHostOutcome<T> = {
  done: { host: SessionBoardHost; value: T }[]
  failed: { host: SessionBoardHost; error: unknown }[]
}

/** Runs `call` on every host's ids at once; one host refusing or unreachable never stops another's. */
export async function onEachBoardHost<T>(
  groups: readonly BoardHostIds[],
  call: (target: RuntimeClientTarget, ids: readonly string[]) => Promise<T>
): Promise<BoardHostOutcome<T>> {
  const results = await Promise.allSettled(groups.map(({ host, ids }) => call(host.target, ids)))
  const outcome: BoardHostOutcome<T> = { done: [], failed: [] }
  results.forEach((result, index) => {
    const { host } = groups[index]
    if (result.status === 'fulfilled') {
      outcome.done.push({ host, value: result.value })
    } else {
      outcome.failed.push({ host, error: result.reason })
    }
  })
  return outcome
}

/** The hosts' refusals, one line each, a server's named. */
export function boardHostFailureText(failed: BoardHostOutcome<unknown>['failed']): string {
  return failed
    .map(({ host, error }) => {
      const message = error instanceof Error ? error.message : String(error)
      return host.name ? `${host.name}: ${message}` : message
    })
    .join('\n')
}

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
