// `questions.*`, `notes.*` and `board.*`: what an agent session asks or tells its owner, and what the owner's
// Orca answers or reads. The agent's calls act on its own entries as the session the host verified; the
// owner's are buttons in Orca.
import {
  BoardOwnerCount,
  BoardOwnerDelete,
  BoardOwnerList,
  BoardOwnerMarkRead,
  NotesOwnerMarkRead,
  QuestionsOwnerAnswer,
  QuestionsOwnerDismiss
} from '../../../../../shared/rpc-contract/session-questions-params'
import {
  ANY_WORKSPACE_CHANGE,
  SESSION_BOARD_ARCHIVE_LIMIT
} from '../../../../../shared/session-board/session-board-entry'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { defineMethod, notShared } from '../../core'
import { ownerOnly } from '../bots-caller-gates'
import { answerQuestionAndMailAsker } from './session-question-answer-delivery'
import { sessionBoardChatsOf } from './session-board-chats'
import { changed, SESSION_BOARD_AGENT_METHODS } from './session-board-agent-methods'

const OWNER_ONLY = 'Only your owner answers questions and reads notes, in Orca.'
const EMPTY_LIST = { feed: [], archive: [], archiveTruncated: false, chatRoots: {}, chats: {} }
const EMPTY_COUNT = { openQuestions: 0, unreadNotes: 0 }

export const SESSION_QUESTION_METHODS = [
  ...SESSION_BOARD_AGENT_METHODS,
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
        context.runtime.notifySessionBoardChanged(ANY_WORKSPACE_CHANGE)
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
        context.runtime.notifySessionBoardChanged(ANY_WORKSPACE_CHANGE)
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
