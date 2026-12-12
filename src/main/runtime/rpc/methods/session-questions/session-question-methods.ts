// `questions.*`, `notes.*` and `board.*`: what an agent session asks or tells its owner, and what the owner's
// Orca answers or reads. The agent's calls act on its own entries as the session the host verified; the
// owner's are buttons in Orca.
import {
  BoardOwnerCount,
  BoardOwnerDelete,
  BoardOwnerList,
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
import { isOrcaSessionId } from '../../../../../shared/agent-session/identity/orca-session-address'
import { createCanonicalOrcaSessionResolver } from '../../../orchestration/addressing/session-lineage/canonical-orca-session-id'
import { readAgentSessionRecordStore } from '../../../orchestration/addressing/session-lineage/structured-session-lineage'
import { defineMethod, InvalidArgumentError, notShared, type RpcContext } from '../../core'
import { ownerOnly } from '../bots-caller-gates'
import { askerOf } from './session-question-asker'
import { answerQuestionAndMailAsker } from './session-question-answer-delivery'

const OWNER_ONLY = 'Only your owner answers questions and reads notes, in Orca.'
const ANY_WORKSPACE = { worktreeId: null, paneKey: null, orcaSessionId: null }

function changed(context: RpcContext, entry: SessionBoardEntry): SessionBoardEntry {
  context.runtime.notifySessionBoardChanged({
    worktreeId: entry.worktreeId,
    paneKey: entry.paneKey,
    orcaSessionId: entry.orcaSessionId
  })
  return entry
}

// One chat-host start per runtime for chat roots; a failed start is retried on the next read.
const hostStartsForRoots = new WeakMap<object, Promise<void>>()

/** Sessions /clear replaced, mapped to their chat's first session; read again once the chat host is up. */
function chatRootsOf(
  context: RpcContext,
  entries: readonly SessionBoardEntry[]
): Record<string, string> {
  const sessions = new Set(
    entries.flatMap(({ orcaSessionId }) =>
      orcaSessionId && isOrcaSessionId(orcaSessionId) ? [orcaSessionId] : []
    )
  )
  const roots: Record<string, string> = {}
  if (sessions.size === 0) {
    return roots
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
    return roots
  }
  const rootOf = createCanonicalOrcaSessionResolver(records)
  for (const session of sessions) {
    const chatRoot = rootOf(session)
    if (chatRoot !== session) {
      roots[session] = chatRoot
    }
  }
  return roots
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
      return { question: entry && changed(context, entry) }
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
      return { note: entry && changed(context, entry) }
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
      const list = context.runtime
        .getOrchestrationDb()
        .listSessionBoardForOwner(params, params.archiveLimit ?? SESSION_BOARD_ARCHIVE_LIMIT)
      return { ...list, chatRoots: chatRootsOf(context, [...list.feed, ...list.archive]) }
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
    name: 'board.owner.count',
    ...notShared('workspace'),
    params: BoardOwnerCount,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      return context.runtime
        .getOrchestrationDb()
        .countSessionBoardOpenEntries(params.worktreeId ?? undefined)
    }
  })
]
