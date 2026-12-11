// An owner's answer, mailed to the session that asked, in the same write that records it: the
// question answers only if its mail is stored, and a retry never mails twice.
import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../../../../shared/agent-session/identity/orca-session-address'
import {
  QUESTION_MAIL_SENDER,
  type SessionBoardEntry
} from '../../../../../shared/session-board/session-board-entry'
import { ORCHESTRATION_SESSION_CALLER_ERROR_CODES as CODES } from '../../../../../shared/orchestration/orchestration-session-caller-codes'
import { readAgentSessionRecordStore } from '../../../orchestration/addressing/session-lineage/structured-session-lineage'
import {
  lookupOrcaAgentSession,
  structuredSessionMailReach
} from '../../../orchestration/mailbox/routing/structured-session-mail-address'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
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
function recipientOf(runtime: OrcaRuntimeService, entry: SessionBoardEntry): string {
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

function answerBody(entry: SessionBoardEntry, text: string): string {
  return `${text}\n\nOnce you have recorded this answer, run \`orca question remove ${entry.id}\`.`
}

/** Records the answer and its mail together; false when the same answer was already recorded. */
export function answerQuestionAndMailAsker(
  runtime: OrcaRuntimeService,
  existing: SessionBoardEntry,
  text: string
): { entry: SessionBoardEntry; first: boolean } {
  const db = runtime.getOrchestrationDb()
  if (existing.state === 'open') {
    // Before the claim: an asker that cannot hear leaves the question open.
    const to = recipientOf(runtime, existing)
    db.db.exec('SAVEPOINT answer_question')
    let answered: ReturnType<typeof db.answerSessionBoardQuestion>
    try {
      answered = db.answerSessionBoardQuestion(existing.id, text)
      if (answered.first) {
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
      db.db.exec('RELEASE answer_question')
    } catch (error) {
      db.db.exec('ROLLBACK TO answer_question')
      db.db.exec('RELEASE answer_question')
      throw error
    }
    if (answered.first) {
      runtime.notifyMessageArrived(to, 'status')
    }
    return answered
  }
  return db.answerSessionBoardQuestion(existing.id, text)
}
