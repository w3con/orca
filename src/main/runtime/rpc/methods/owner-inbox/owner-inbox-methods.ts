// `questions.*`, `notes.*` and `inbox.*`: what an agent session asks or tells its owner, and what the owner's
// Orca answers or reads. The agent's calls act on its own entries as the session the host verified; the
// owner's are buttons in Orca.
import {
  InboxOwnerAnswer,
  InboxOwnerDelete,
  InboxOwnerDismiss,
  InboxOwnerList,
  InboxOwnerMarkNoteRead,
  InboxOwnerMarkRead
} from '../../../../../shared/rpc-contract/owner-inbox-params'
import {
  ANY_WORKSPACE_CHANGE,
  OWNER_INBOX_ARCHIVE_LIMIT
} from '../../../../../shared/owner-inbox/owner-inbox-entry'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { defineMethod, notShared } from '../../core'
import { ownerOnly } from '../bots-caller-gates'
import { answerQuestionAndMailAsker } from './owner-inbox-answer-delivery'
import { ownerInboxChatsOf } from './owner-inbox-chats'
import { changed, OWNER_INBOX_AGENT_METHODS } from './owner-inbox-agent-methods'
import { OWNER_INBOX_OPEN_COUNT_METHODS } from './owner-inbox-open-counts-method'

const OWNER_ONLY = 'Only your owner answers questions and reads notes, in Orca.'
const EMPTY_LIST = { feed: [], archive: [], archiveTruncated: false, chatRoots: {}, chats: {} }

export const OWNER_INBOX_METHODS = [
  ...OWNER_INBOX_AGENT_METHODS,
  ...OWNER_INBOX_OPEN_COUNT_METHODS,
  defineMethod({
    name: 'inbox.owner.answer',
    ...notShared('workspace'),
    params: InboxOwnerAnswer,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const existing = context.runtime.getOrchestrationDb().getOwnerInboxEntry(params.id)
      if (!existing || existing.kind !== 'question') {
        throw new OrchestrationError('question_not_found', `No question ${params.id} was found.`, {
          effectsApplied: false
        })
      }
      const { entry, first } = answerQuestionAndMailAsker(
        context.runtime,
        existing,
        params.text,
        params.revision
      )
      return { question: first ? changed(context, entry) : entry }
    }
  }),
  defineMethod({
    name: 'inbox.owner.dismiss',
    ...notShared('workspace'),
    params: InboxOwnerDismiss,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const { entry, changed: dismissed } = context.runtime
        .getOrchestrationDb()
        .dismissOwnerInboxQuestion(params.id, params.revision)
      return { question: dismissed ? changed(context, entry) : entry }
    }
  }),
  defineMethod({
    name: 'inbox.owner.markNoteRead',
    ...notShared('workspace'),
    params: InboxOwnerMarkNoteRead,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const { entry, changed: marked } = context.runtime
        .getOrchestrationDb()
        .markOwnerInboxNoteRead(params.id)
      return { note: marked ? changed(context, entry) : entry }
    }
  }),
  defineMethod({
    name: 'inbox.owner.list',
    ...notShared('workspace'),
    params: InboxOwnerList,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const archiveLimit = params.archiveLimit ?? OWNER_INBOX_ARCHIVE_LIMIT
      // A read opens no database: a host no agent ever wrote to starts no orchestration services for a badge.
      const db = context.runtime.getExistingOrchestrationDb()
      if (!db) {
        return { ...EMPTY_LIST, archiveLimit }
      }
      const list = db.listOwnerInbox(params, archiveLimit)
      return { ...list, ...ownerInboxChatsOf([...list.feed, ...list.archive]) }
    }
  }),
  defineMethod({
    name: 'inbox.owner.delete',
    ...notShared('workspace'),
    params: InboxOwnerDelete,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const deleted = context.runtime
        .getOrchestrationDb()
        .deleteOwnerInboxArchivedEntries(params.ids)
      if (deleted > 0) {
        // Readers re-read every workspace on any change, so one notice covers rows from many.
        context.runtime.notifyOwnerInboxChanged(ANY_WORKSPACE_CHANGE)
      }
      return { deleted }
    }
  }),
  defineMethod({
    name: 'inbox.owner.markRead',
    ...notShared('workspace'),
    params: InboxOwnerMarkRead,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const notes = context.runtime.getOrchestrationDb().markOwnerInboxNotesRead(params.ids)
      if (notes.length > 0) {
        context.runtime.notifyOwnerInboxChanged(ANY_WORKSPACE_CHANGE)
      }
      return { notes }
    }
  })
]
