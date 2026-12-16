// What the main window publishes of the Inbox for its own window, and what that window asks of it. The main window
// owns the Inbox's hosts, stores and writes, so a request runs there with the code the Inbox pane runs.
import type { Translate } from '@/i18n/use-translate'
import type {
  InboxPopoutRequest,
  InboxPopoutRequestKind,
  InboxPopoutResult
} from '../../../../shared/owner-inbox/inbox-popout-request'
import {
  normalizeInboxSourceFilter,
  type InboxSourceFilter
} from '../../../../shared/owner-inbox/inbox-source-filter'
import { OWNER_INBOX_ARCHIVE_LIMIT_MAX } from '../../../../shared/owner-inbox/owner-inbox-entry'
import type { BotFeedItem, FeedSource, InboxEntryFeedItem } from '../inbox/all-owner-feed-items'
import type { InboxPanelModel } from '../inbox/InboxPanel'
import type { InboxNotesReadFailure } from '../inbox/InboxMarkAllRead'
import { inboxOwnerActions } from '../inbox/inbox-owner-actions'

/** The Inbox page as the main window shows it; plain data, so it crosses the window boundary. */
export type InboxPopoutSnapshot = {
  feed: InboxPanelModel['feed']
  absent: readonly FeedSource[]
  savedFilter: InboxSourceFilter
}

export function toInboxPopoutSnapshot(model: InboxPanelModel): InboxPopoutSnapshot {
  const { loaded, failed, level, archiveTruncated, sources, hidden, items, archive, archiveAll } =
    model.feed
  return {
    feed: { loaded, failed, level, archiveTruncated, sources, hidden, items, archive, archiveAll },
    absent: model.absent,
    savedFilter: model.savedFilter
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export function isInboxPopoutSnapshot(value: unknown): value is InboxPopoutSnapshot {
  return (
    isRecord(value) &&
    isRecord(value.feed) &&
    value.feed.hidden instanceof Set &&
    Array.isArray(value.feed.items) &&
    Array.isArray(value.feed.archive) &&
    Array.isArray(value.feed.archiveAll) &&
    Array.isArray(value.feed.sources) &&
    Array.isArray(value.absent) &&
    isRecord(value.savedFilter)
  )
}

/** What each request carries; a kind the shared list has and this map lacks fails to type-check below. */
type InboxPopoutPayloads = {
  answer: { item: InboxEntryFeedItem; text: string }
  dismiss: { item: InboxEntryFeedItem }
  read: { item: InboxEntryFeedItem }
  readNotes: { notes: InboxEntryFeedItem[] }
  deleteArchived: { items: InboxEntryFeedItem[] }
  answerBot: { item: BotFeedItem; text: string }
  cancelBot: { item: BotFeedItem }
  setSourceFilter: { filter: InboxSourceFilter }
  setArchiveLimit: { limit: number }
  retryRead: Record<string, never>
}

type InboxPopoutMessage = {
  [K in InboxPopoutRequestKind]: { kind: K; payload: InboxPopoutPayloads[K] }
}[InboxPopoutRequestKind]

const isEntryItem = (value: unknown): value is InboxEntryFeedItem =>
  isRecord(value) &&
  value.kind === 'entry' &&
  isRecord(value.host) &&
  typeof value.host.hostId === 'string' &&
  isRecord(value.entry) &&
  typeof value.entry.id === 'string' &&
  typeof value.entry.revision === 'number'

const isEntryItems = (value: unknown): value is InboxEntryFeedItem[] =>
  Array.isArray(value) && value.every(isEntryItem)

const isBotItem = (value: unknown): value is BotFeedItem =>
  isRecord(value) &&
  value.kind === 'bot' &&
  isRecord(value.bot) &&
  isRecord(value.item) &&
  typeof value.item.uid === 'string'

/** Reads a request from the Inbox window at the boundary: only what the Inbox sends gets through. */
function parseInboxPopoutRequest({ kind, payload }: InboxPopoutRequest): InboxPopoutMessage | null {
  if (!isRecord(payload)) {
    return null
  }
  switch (kind) {
    case 'answer':
      return isEntryItem(payload.item) && typeof payload.text === 'string'
        ? { kind, payload: { item: payload.item, text: payload.text } }
        : null
    case 'dismiss':
    case 'read':
      return isEntryItem(payload.item) ? { kind, payload: { item: payload.item } } : null
    case 'readNotes':
      return isEntryItems(payload.notes) ? { kind, payload: { notes: payload.notes } } : null
    case 'deleteArchived':
      return isEntryItems(payload.items) ? { kind, payload: { items: payload.items } } : null
    case 'answerBot':
      return isBotItem(payload.item) && typeof payload.text === 'string'
        ? { kind, payload: { item: payload.item, text: payload.text } }
        : null
    case 'cancelBot':
      return isBotItem(payload.item) ? { kind, payload: { item: payload.item } } : null
    case 'setSourceFilter':
      return { kind, payload: { filter: normalizeInboxSourceFilter(payload.filter) } }
    case 'setArchiveLimit':
      return typeof payload.limit === 'number' && Number.isFinite(payload.limit)
        ? { kind, payload: { limit: payload.limit } }
        : null
    case 'retryRead':
      return { kind, payload: {} }
  }
}

type DeleteFailure = { title: string; description: string }
type DeleteArchivedValue = { deletedKeys: readonly string[]; failure: DeleteFailure | null }

/** The Inbox window's side: carries a request to the main window; a refusal comes back as the error it was. */
async function askMainWindow<K extends InboxPopoutRequestKind>(
  kind: K,
  payload: InboxPopoutPayloads[K]
): Promise<unknown> {
  const result = await window.api.inboxPopout.perform({ kind, payload })
  if (!result.ok) {
    // Cards read `code` to tell a reworded question from other refusals.
    throw Object.assign(new Error(result.error.message), { code: result.error.code })
  }
  return result.value
}

const isNotesReadFailure = (value: unknown): value is NonNullable<InboxNotesReadFailure> =>
  isRecord(value) && typeof value.text === 'string' && value.hostIds instanceof Set

const isDeleteArchivedValue = (value: unknown): value is DeleteArchivedValue =>
  isRecord(value) &&
  Array.isArray(value.deletedKeys) &&
  value.deletedKeys.every((key) => typeof key === 'string')

/** The owner actions of the Inbox window: each runs in the main window, on the very item the card showed (its
 *  revision included), and the card gets the outcome. */
export function relayedInboxOwnerActions(
  showDeleteFailure: (failure: DeleteFailure) => void
): InboxPanelModel['actions'] {
  return {
    answer: async (item, text) => void (await askMainWindow('answer', { item, text })),
    dismiss: async (item) => void (await askMainWindow('dismiss', { item })),
    read: async (item) => void (await askMainWindow('read', { item })),
    readNotes: async (notes) => {
      const refused = await askMainWindow('readNotes', { notes: [...notes] })
      return isNotesReadFailure(refused) ? refused : null
    },
    deleteArchived: async (items) => {
      const outcome = await askMainWindow('deleteArchived', { items: [...items] })
      if (!isDeleteArchivedValue(outcome)) {
        return []
      }
      if (outcome.failure) {
        showDeleteFailure(outcome.failure)
      }
      return outcome.deletedKeys
    },
    answerBot: async (item, text) => void (await askMainWindow('answerBot', { item, text })),
    cancelBot: async (item) => void (await askMainWindow('cancelBot', { item }))
  }
}

export const askToSetSourceFilter = (filter: InboxSourceFilter): Promise<unknown> =>
  askMainWindow('setSourceFilter', { filter })
export const askToSetArchiveLimit = (limit: number): Promise<unknown> =>
  askMainWindow('setArchiveLimit', { limit })
export const askToRetryRead = (): Promise<unknown> => askMainWindow('retryRead', {})

function failureOf(failure: unknown): InboxPopoutResult {
  const message = failure instanceof Error ? failure.message : String(failure)
  const code = isRecord(failure) && typeof failure.code === 'string' ? failure.code : undefined
  return { ok: false, error: { message, ...(code ? { code } : {}) } }
}

const ok = (value?: unknown): InboxPopoutResult => ({ ok: true, value })

/** The main window's side: runs the Inbox window's request on the model the Inbox pane runs on. */
export async function performInboxPopoutRequest(
  request: InboxPopoutRequest,
  model: InboxPanelModel,
  t: Translate
): Promise<InboxPopoutResult> {
  const message = parseInboxPopoutRequest(request)
  if (!message) {
    return failureOf(new Error('The Inbox request was not understood.'))
  }
  try {
    const { actions } = model
    switch (message.kind) {
      case 'answer':
        return ok(await actions.answer(message.payload.item, message.payload.text))
      case 'dismiss':
        return ok(await actions.dismiss(message.payload.item))
      case 'read':
        return ok(await actions.read(message.payload.item))
      case 'readNotes':
        return ok(await actions.readNotes(message.payload.notes))
      case 'deleteArchived': {
        // A refusal is shown in the window that asked, not behind it in the main window.
        let failure: DeleteFailure | null = null
        const deleting = inboxOwnerActions(t, (title, description) => {
          failure = { title, description }
        })
        const deletedKeys = await deleting.deleteArchived(message.payload.items)
        return ok({ deletedKeys, failure } satisfies DeleteArchivedValue)
      }
      case 'answerBot':
        return ok(await actions.answerBot(message.payload.item, message.payload.text))
      case 'cancelBot':
        return ok(await actions.cancelBot(message.payload.item))
      case 'setSourceFilter':
        return ok(model.setSourceFilter(message.payload.filter))
      case 'setArchiveLimit':
        return ok(
          model.setArchiveLimit(
            Math.max(0, Math.min(message.payload.limit, OWNER_INBOX_ARCHIVE_LIMIT_MAX))
          )
        )
      case 'retryRead':
        return ok(model.retryRead())
    }
  } catch (failure) {
    return failureOf(failure)
  }
}
