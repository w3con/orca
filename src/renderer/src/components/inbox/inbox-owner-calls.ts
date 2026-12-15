import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import type { InboxHost } from './inbox-hosts'
import type { InboxEntryFeedItem } from './all-owner-feed-items'

export const markNoteRead = (target: RuntimeClientTarget, id: string): Promise<OwnerInboxEntry> =>
  callRuntimeRpc<{ note: OwnerInboxEntry }>(target, 'inbox.owner.markNoteRead', { id }).then(
    (result) => result.note
  )

/** Reads the unread notes among `ids`; returns the notes it read. */
export const markNotesRead = (
  target: RuntimeClientTarget,
  ids: readonly string[]
): Promise<readonly OwnerInboxEntry[]> =>
  callRuntimeRpc<{ notes: OwnerInboxEntry[] }>(target, 'inbox.owner.markRead', {
    ids: [...ids]
  }).then((result) => result.notes)

/** `revision`: the wording of the question the owner read; the host refuses it once the agent changed it. */
export const answerQuestion = (
  target: RuntimeClientTarget,
  id: string,
  revision: number,
  text: string
): Promise<OwnerInboxEntry> =>
  callRuntimeRpc<{ question: OwnerInboxEntry }>(target, 'inbox.owner.answer', {
    id,
    revision,
    text
  }).then((result) => result.question)

export const dismissQuestion = (
  target: RuntimeClientTarget,
  id: string,
  revision: number
): Promise<OwnerInboxEntry> =>
  callRuntimeRpc<{ question: OwnerInboxEntry }>(target, 'inbox.owner.dismiss', {
    id,
    revision
  }).then((result) => result.question)

/** Why a host kept a question open on an owner's answer or archive, when it says. */
export function questionRefusalCode(
  failure: unknown
): 'question_changed' | 'asker_unavailable' | null {
  const code =
    typeof failure === 'object' && failure !== null && 'code' in failure ? failure.code : null
  return code === 'question_changed' || code === 'asker_unavailable' ? code : null
}

/** Deletes archived entries from the Inbox; the host refuses to delete an open one. */
export const deleteArchivedEntries = (
  target: RuntimeClientTarget,
  ids: readonly string[]
): Promise<void> =>
  callRuntimeRpc<{ deleted: number }>(target, 'inbox.owner.delete', { ids: [...ids] }).then(
    () => undefined
  )

/** A inbox host and the ids of its own entries to act on. */
export type InboxHostIds = { host: InboxHost; ids: string[] }

/** Entry items' ids by the host whose inbox holds them, in the order hosts first appear. */
export function groupByInboxHost(
  items: readonly Pick<InboxEntryFeedItem, 'host' | 'entry'>[]
): InboxHostIds[] {
  const groups = new Map<string, InboxHostIds>()
  for (const { host, entry } of items) {
    const group = groups.get(host.hostId) ?? { host, ids: [] }
    group.ids.push(entry.id)
    groups.set(host.hostId, group)
  }
  return [...groups.values()]
}

export type InboxHostOutcome<T> = {
  done: { host: InboxHost; value: T }[]
  failed: { host: InboxHost; error: unknown }[]
}

/** Runs `call` on every host's ids at once; one host refusing or unreachable never stops another's. */
export async function onEachInboxHost<T>(
  groups: readonly InboxHostIds[],
  call: (target: RuntimeClientTarget, ids: readonly string[]) => Promise<T>
): Promise<InboxHostOutcome<T>> {
  const results = await Promise.allSettled(groups.map(({ host, ids }) => call(host.target, ids)))
  const outcome: InboxHostOutcome<T> = { done: [], failed: [] }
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
export function inboxHostFailureText(failed: InboxHostOutcome<unknown>['failed']): string {
  return failed
    .map(({ host, error }) => {
      const message = error instanceof Error ? error.message : String(error)
      return host.name ? `${host.name}: ${message}` : message
    })
    .join('\n')
}
