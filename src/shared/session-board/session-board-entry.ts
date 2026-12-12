// What an agent session keeps for its owner on the session board: questions it waits on, and notes it wants
// them to see. The owner's answer to a question comes back to the session as mail from QUESTION_MAIL_SENDER;
// a note mails nobody, the owner reads it in Orca.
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

/** The oldest closed entries the owner's archive leaves out beyond this many. */
export const SESSION_BOARD_ARCHIVE_LIMIT = 50
/** The most archived entries one read, or one delete, may name. */
export const SESSION_BOARD_ARCHIVE_LIMIT_MAX = 1000

/** Days Settings offers to keep archived entries; null keeps them for good. */
export const SESSION_BOARD_RETENTION_DAY_CHOICES = [30, 90, 365] as const
const DEFAULT_SESSION_BOARD_RETENTION_DAYS = 90

export type InboxArchiveSettings = {
  /** Days the Inbox keeps archived questions and notes before deleting them; null keeps them. Unset: 90. */
  inboxArchiveRetentionDays?: number | null
}

/** Days archived entries are kept, or null to keep them; anything but a positive whole number keeps the default. */
export function sessionBoardRetentionDays(value: number | null | undefined): number | null {
  if (value === null) {
    return null
  }
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : DEFAULT_SESSION_BOARD_RETENTION_DAYS
}

/** An agent's own calls act as the session that makes them, so the host verifies that session. */
export const SESSION_BOARD_AGENT_METHOD_NAMES = [
  'questions.add',
  'questions.update',
  'questions.remove',
  'questions.list',
  'notes.add',
  'notes.update',
  'notes.remove',
  'notes.list'
] as const

/** The sender an owner's answer is mailed from. Only Orca writes it. */
export const QUESTION_MAIL_SENDER = 'orca:questions'

/**
 * The close note of a question its owner archived without answering. It tells that apart from one the agent
 * removed with no schema change, and reads plainly where an agent lists its removed questions.
 * The text must never change: stored rows are recognized by it.
 */
export const QUESTION_DISMISSED_NOTE = 'Your owner archived this question without answering.'

export type SessionBoardEntry = {
  id: string
  kind: SessionBoardKind
  worktreeId: string | null
  paneKey: string | null
  orcaSessionId: string | null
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

/**
 * What `board.owner.list` answers with. `feed` is the questions waiting and the notes unread, oldest first.
 * `archive` is the answered and removed questions and the read and removed notes, newest first, at most
 * `archiveLimit`; `archiveTruncated` says older ones were left out.
 */
export type SessionBoardOwnerList = {
  feed: SessionBoardEntry[]
  archive: SessionBoardEntry[]
  archiveLimit: number
  archiveTruncated: boolean
  /** A chat's first session for each `orcaSessionId` a /clear moved past it, so the Inbox groups a chat
   *  under one id. Absent from older hosts. */
  chatRoots?: Record<string, string>
  /** Each chat's name and start, keyed by its first session. Absent from older hosts. */
  chats?: Record<string, SessionBoardChat>
}

/** A chat as the Inbox names it: its conversation name, or null when it has none, and when it started. */
export type SessionBoardChat = { name: string | null; startedAt: number }

/** What `board.owner.count` answers with: what waits for the owner, in one workspace or all. */
export type SessionBoardCount = { openQuestions: number; unreadNotes: number }
