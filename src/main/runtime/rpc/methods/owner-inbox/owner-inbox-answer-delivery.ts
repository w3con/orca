// An owner's answer, mailed to the session that asked, in the same write that records it: the
// question answers only if its mail is stored, and a retry never mails twice.
import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../../../../shared/agent-session/identity/orca-session-address'
import {
  QUESTION_MAIL_SENDER,
  type QuestionEntry
} from '../../../../../shared/owner-inbox/owner-inbox-entry'
import { ORCHESTRATION_SESSION_CALLER_ERROR_CODES as CODES } from '../../../../../shared/orchestration/orchestration-session-caller-codes'
import { readAgentSessionRecordStore } from '../../../orchestration/addressing/session-lineage/structured-session-lineage'
import {
  lookupOrcaAgentSession,
  structuredSessionMailReach
} from '../../../orchestration/mailbox/routing/structured-session-mail-address'
import { questionChanged } from '../../../orchestration/db/owner-inbox/owner-inbox-question-changed'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import { runLifecycleWriteTransaction } from '../../../orchestration/db/lifecycle-write-transaction-runner'
import type { OrcaRuntimeService } from '../../../orca-runtime'

const NO_EFFECTS = { effectsApplied: false } as const

export function questionAnswerMailId(questionId: string): string {
  return `msg_question_answer_${questionId}`
}

function chatIsReachable(runtime: OrcaRuntimeService, sessionId: string): boolean {
  const store = readAgentSessionRecordStore()
  const found = store ? lookupOrcaAgentSession(store, sessionId) : undefined
  if (!store || found?.kind !== 'found') {
    return false
  }
  const reach = structuredSessionMailReach(store, found.record, runtime.getOrchestrationDb())
  return reach.kind === 'reachable' || reach.kind === 'unverifiable'
}

/** The mailbox that reaches the asker now: the terminal in its pane today, else its chat. */
function recipientOf(runtime: OrcaRuntimeService, entry: QuestionEntry): string {
  const handle = entry.paneKey ? runtime.getTerminalHandleForPaneKey(entry.paneKey) : null
  if (handle) {
    return handle
  }
  const sessionId = entry.orcaSessionId
  if (sessionId && isOrcaSessionId(sessionId) && chatIsReachable(runtime, sessionId)) {
    return formatOrcaSessionAddress(sessionId)
  }
  throw new OrchestrationError(
    entry.paneKey ? 'terminal_not_found' : CODES.notLive,
    `The agent that asked "${entry.title}" is not running here any more, so it cannot receive the answer. The question stays open.`,
    NO_EFFECTS
  )
}

function answerBody(entry: QuestionEntry, text: string): string {
  return `${text}\n\nOnce you have recorded this answer, run \`orca question remove ${entry.id}\`.`
}

/** Records the answer and its mail together; false when the same answer was already recorded. */
export function answerQuestionAndMailAsker(
  runtime: OrcaRuntimeService,
  existing: QuestionEntry,
  text: string,
  revision: number
): { entry: QuestionEntry; first: boolean } {
  const db = runtime.getOrchestrationDb()
  // Ahead of the recipient: an owner who read an old wording needs that said, whoever could hear it.
  if (existing.state === 'open' && existing.revision !== revision) {
    throw questionChanged(existing)
  }
  // Before the claim: an asker that cannot hear leaves the question open. A settled question needs no
  // recipient: the store says whether the same answer is a retry or a conflict.
  const to = existing.state === 'open' ? recipientOf(runtime, existing) : null
  const answered = runLifecycleWriteTransaction(db.db, 'answer_question', () => {
    const result = db.answerOwnerInboxQuestion(existing.id, text, revision)
    if (result.first && to) {
      db.insertMessage({
        id: questionAnswerMailId(existing.id),
        from: QUESTION_MAIL_SENDER,
        to,
        type: 'status',
        subject: `Answer: ${existing.title}`,
        body: answerBody(existing, text),
        payload: JSON.stringify({ questionId: existing.id }),
        orcaAuthored: 'question-answer'
      })
    }
    return result
  })
  if (answered.first && to) {
    runtime.notifyMessageArrived(to, 'status')
  }
  return answered
}
