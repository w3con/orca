// `questions.*`, `notes.*` and `board.*`: what an agent session asks or tells its owner, and what the owner's
// Orca answers or reads. The agent's calls act on its own entries as the session the host verified; the
// owner's are buttons in Orca.
import {
  BoardOwnerCount,
  BoardOwnerDelete,
  BoardOwnerList,
  BoardOwnerMarkRead,
  NotesAdd,
  NotesList,
  NotesOwnerMarkRead,
  NotesRemove,
  NotesUpdate,
  QuestionsAdd,
  QuestionsList,
  QuestionsOwnerAnswer,
  QuestionsOwnerDismiss,
  QuestionsRemove,
  QuestionsUpdate
} from '../../../../../shared/rpc-contract/session-questions-params'
import type { BotItemAsk } from '../../../../../shared/bots/bot-item-ask'
import {
  QUESTION_DISMISSED_NOTE,
  SESSION_BOARD_ARCHIVE_LIMIT,
  type SessionBoardEntry
} from '../../../../../shared/session-board/session-board-entry'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { defineMethod, InvalidArgumentError, notShared, type RpcContext } from '../../core'
import { ownerOnly } from '../bots-caller-gates'
import { askerOf } from './session-question-asker'
import { answerQuestionAndMailAsker } from './session-question-answer-delivery'
import { sessionBoardChatsOf } from './session-board-chats'

const OWNER_ONLY = 'Only your owner answers questions and reads notes, in Orca.'
const ANY_WORKSPACE = { worktreeId: null, paneKey: null, orcaSessionId: null }
const EMPTY_LIST = { feed: [], archive: [], archiveTruncated: false, chatRoots: {}, chats: {} }
const EMPTY_COUNT = { openQuestions: 0, unreadNotes: 0 }

function changed(context: RpcContext, entry: SessionBoardEntry): SessionBoardEntry {
  context.runtime.notifySessionBoardChanged({
    worktreeId: entry.worktreeId,
    paneKey: entry.paneKey,
    orcaSessionId: entry.orcaSessionId
  })
  return entry
}

/** An update that names nothing is a mistake, not a quiet no-op. */
function changeOf(change: { title?: string; body?: string; ask?: BotItemAsk }) {
  if (change.title === undefined && change.body === undefined && change.ask === undefined) {
    throw new InvalidArgumentError('Name what to change: the title, the text, or the options.')
  }
  return change
}

export const SESSION_QUESTION_METHODS = [
  defineMethod({
    name: 'questions.add',
    ...notShared('workspace'),
    params: QuestionsAdd,
    handler: async (params, context) => {
      const asker = await askerOf(context)
      const entry = context.runtime.getOrchestrationDb().addSessionBoardEntry({
        kind: 'question',
        asker,
        title: params.title,
        body: params.context ?? '',
        ask: params.ask
      })
      return { question: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'questions.update',
    ...notShared('workspace'),
    params: QuestionsUpdate,
    handler: async (params, context) => {
      const asker = await askerOf(context)
      const entry = context.runtime
        .getOrchestrationDb()
        .updateSessionBoardEntry(
          'question',
          params.id,
          asker,
          changeOf({ title: params.title, body: params.context, ask: params.ask })
        )
      return { question: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'questions.remove',
    ...notShared('workspace'),
    params: QuestionsRemove,
    handler: async (params, context) => {
      const asker = await askerOf(context)
      // That text marks a question the owner archived, so an agent cannot pass its removal off as one.
      if (params.note?.trim() === QUESTION_DISMISSED_NOTE) {
        throw new InvalidArgumentError('That note is reserved for questions your owner archives.')
      }
      const entry = context.runtime
        .getOrchestrationDb()
        .removeSessionBoardEntry('question', params.id, asker, params.note)
      return { question: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'questions.list',
    ...notShared('workspace'),
    params: QuestionsList,
    handler: async (params, context) => ({
      questions: context.runtime
        .getOrchestrationDb()
        .listSessionBoardEntriesForAsker('question', await askerOf(context), {
          all: params.all === true
        })
    })
  }),
  defineMethod({
    name: 'questions.owner.answer',
    ...notShared('workspace'),
    params: QuestionsOwnerAnswer,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const existing = context.runtime.getOrchestrationDb().getSessionBoardEntry(params.id)
      if (!existing || existing.kind !== 'question') {
        throw new OrchestrationError('question_not_found', `No question ${params.id} was found.`, {
          effectsApplied: false
        })
      }
      const { entry, first } = answerQuestionAndMailAsker(context.runtime, existing, params.text)
      return { question: first ? changed(context, entry) : entry }
    }
  }),
  defineMethod({
    name: 'questions.owner.dismiss',
    ...notShared('workspace'),
    params: QuestionsOwnerDismiss,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const { entry, changed: dismissed } = context.runtime
        .getOrchestrationDb()
        .dismissSessionBoardQuestion(params.id)
      return { question: dismissed ? changed(context, entry) : entry }
    }
  }),
  defineMethod({
    name: 'notes.add',
    ...notShared('workspace'),
    params: NotesAdd,
    handler: async (params, context) => {
      const asker = await askerOf(context)
      const entry = context.runtime.getOrchestrationDb().addSessionBoardEntry({
        kind: 'note',
        asker,
        title: params.title,
        body: params.body ?? ''
      })
      return { note: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'notes.update',
    ...notShared('workspace'),
    params: NotesUpdate,
    handler: async (params, context) => {
      const asker = await askerOf(context)
      const entry = context.runtime
        .getOrchestrationDb()
        .updateSessionBoardEntry(
          'note',
          params.id,
          asker,
          changeOf({ title: params.title, body: params.body })
        )
      return { note: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'notes.remove',
    ...notShared('workspace'),
    params: NotesRemove,
    handler: async (params, context) => {
      const asker = await askerOf(context)
      const entry = context.runtime
        .getOrchestrationDb()
        .removeSessionBoardEntry('note', params.id, asker, undefined)
      return { note: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'notes.list',
    ...notShared('workspace'),
    params: NotesList,
    handler: async (params, context) => ({
      notes: context.runtime
        .getOrchestrationDb()
        .listSessionBoardEntriesForAsker('note', await askerOf(context), {
          all: params.all === true
        })
    })
  }),
  defineMethod({
    name: 'notes.owner.markRead',
    ...notShared('workspace'),
    params: NotesOwnerMarkRead,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const { entry, changed: marked } = context.runtime
        .getOrchestrationDb()
        .markSessionBoardNoteRead(params.id)
      return { note: marked ? changed(context, entry) : entry }
    }
  }),
  defineMethod({
    name: 'board.owner.list',
    ...notShared('workspace'),
    params: BoardOwnerList,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const archiveLimit = params.archiveLimit ?? SESSION_BOARD_ARCHIVE_LIMIT
      // A read opens no database: a host no agent ever wrote to starts no orchestration services for a badge.
      const db = context.runtime.getExistingOrchestrationDb()
      if (!db) {
        return { ...EMPTY_LIST, archiveLimit }
      }
      const list = db.listSessionBoardForOwner(params, archiveLimit)
      return { ...list, ...sessionBoardChatsOf(context, [...list.feed, ...list.archive]) }
    }
  }),
  defineMethod({
    name: 'board.owner.delete',
    ...notShared('workspace'),
    params: BoardOwnerDelete,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const deleted = context.runtime
        .getOrchestrationDb()
        .deleteSessionBoardArchivedEntries(params.ids)
      if (deleted > 0) {
        // Readers re-read every workspace on any change, so one notice covers rows from many.
        context.runtime.notifySessionBoardChanged(ANY_WORKSPACE)
      }
      return { deleted }
    }
  }),
  defineMethod({
    name: 'board.owner.markRead',
    ...notShared('workspace'),
    params: BoardOwnerMarkRead,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      const notes = context.runtime.getOrchestrationDb().markSessionBoardNotesRead(params.ids)
      if (notes.length > 0) {
        context.runtime.notifySessionBoardChanged(ANY_WORKSPACE)
      }
      return { notes }
    }
  }),
  defineMethod({
    name: 'board.owner.count',
    ...notShared('workspace'),
    params: BoardOwnerCount,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      return (
        context.runtime
          .getExistingOrchestrationDb()
          ?.countSessionBoardOpenEntries(params.worktreeId ?? undefined) ?? EMPTY_COUNT
      )
    }
  })
]
