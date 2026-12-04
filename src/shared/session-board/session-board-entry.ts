// What an agent session keeps for its owner on the session board: questions it waits on, and later
// notes. The owner's answer comes back to the session as mail from QUESTION_MAIL_SENDER.
import { BOT_ITEM_LIMITS } from '../bots/bot-items'
import type { BotItemAsk } from '../bots/bot-item-ask'

export const SESSION_BOARD_KINDS = ['question', 'note'] as const
export type SessionBoardKind = (typeof SESSION_BOARD_KINDS)[number]

export const SESSION_BOARD_STATES = ['open', 'answered', 'removed', 'read'] as const
export type SessionBoardState = (typeof SESSION_BOARD_STATES)[number]

export const SESSION_BOARD_LIMITS = {
  title: BOT_ITEM_LIMITS.title,
  body: BOT_ITEM_LIMITS.description,
  answer: BOT_ITEM_LIMITS.description
} as const

/** An agent's own calls act as the session that makes them, so the host verifies that session. */
export const SESSION_QUESTION_AGENT_METHOD_NAMES = [
  'questions.add',
  'questions.remove',
  'questions.list'
] as const

/** The sender an owner's answer is mailed from. Only Orca writes it. */
export const QUESTION_MAIL_SENDER = 'orca:questions'

export type SessionBoardEntry = {
  id: string
  kind: SessionBoardKind
  worktreeId: string | null
  paneKey: string | null
  orcaSessionId: string | null
  terminalHandle: string | null
  title: string
  body: string
  ask: BotItemAsk | null
  state: SessionBoardState
  answerText: string | null
  closeNote: string | null
  createdAt: number
  updatedAt: number
  closedAt: number | null
}

/** Where the board changed, so a reader of one session or workspace knows whether to read again. */
export type SessionBoardChange = Pick<SessionBoardEntry, 'worktreeId' | 'paneKey' | 'orcaSessionId'>

/** What `questions.owner.list` answers with. */
export type SessionQuestionOwnerList = { questions: SessionBoardEntry[] }
