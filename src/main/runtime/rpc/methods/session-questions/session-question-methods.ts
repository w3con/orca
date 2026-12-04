// `questions.*`: what an agent session asks its owner, and what the owner's Orca answers. The agent's
// calls act on its own questions as the session the host verified; the owner's are buttons in Orca.
import {
  QuestionsAdd,
  QuestionsList,
  QuestionsOwnerAnswer,
  QuestionsOwnerList,
  QuestionsRemove
} from '../../../../../shared/rpc-contract/session-questions-params'
import {
  SESSION_BOARD_LIMITS,
  type SessionBoardEntry
} from '../../../../../shared/session-board/session-board-entry'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../../core'
import { ownerOnly } from '../bots-caller-gates'
import { askerOf } from './session-question-asker'
import { answerQuestionAndMailAsker } from './session-question-answer-delivery'

const OWNER_ONLY = 'Only your owner answers questions, in Orca.'

function changed(context: RpcContext, entry: SessionBoardEntry): SessionBoardEntry {
  context.runtime.notifySessionBoardChanged({
    worktreeId: entry.worktreeId,
    paneKey: entry.paneKey,
    orcaSessionId: entry.orcaSessionId
  })
  return entry
}

export const SESSION_QUESTION_METHODS = [
  defineMethod({
    name: 'questions.add',
    permission: 'workspace',
    params: QuestionsAdd,
    handler: (params, context) => {
      const asker = askerOf(context)
      const body = params.context ?? ''
      if (body.length > SESSION_BOARD_LIMITS.body) {
        throw new InvalidArgumentError(
          `The context is over ${SESSION_BOARD_LIMITS.body} characters; put the detail in a file and name it.`
        )
      }
      const entry = context.runtime.getOrchestrationDb().addSessionBoardEntry({
        kind: 'question',
        asker,
        title: params.title,
        body,
        ask: params.ask
      })
      return { question: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'questions.remove',
    permission: 'workspace',
    params: QuestionsRemove,
    handler: (params, context) => {
      const asker = askerOf(context)
      if ((params.note?.length ?? 0) > SESSION_BOARD_LIMITS.body) {
        throw new InvalidArgumentError(`The note is over ${SESSION_BOARD_LIMITS.body} characters.`)
      }
      const entry = context.runtime
        .getOrchestrationDb()
        .removeSessionBoardQuestion(params.id, asker, params.note)
      return { question: changed(context, entry) }
    }
  }),
  defineMethod({
    name: 'questions.list',
    permission: 'workspace',
    params: QuestionsList,
    handler: (params, context) => ({
      questions: context.runtime
        .getOrchestrationDb()
        .listSessionBoardQuestionsForAsker(askerOf(context), {
          includeRemoved: params.all === true
        })
    })
  }),
  defineMethod({
    name: 'questions.owner.list',
    permission: 'workspace',
    params: QuestionsOwnerList,
    handler: (params, context) => {
      ownerOnly(context, OWNER_ONLY)
      return {
        questions: context.runtime.getOrchestrationDb().listSessionBoardQuestionsForSession(params)
      }
    }
  }),
  defineMethod({
    name: 'questions.owner.answer',
    permission: 'workspace',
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
  })
]
