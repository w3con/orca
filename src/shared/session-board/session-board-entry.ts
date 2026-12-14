// What an agent session keeps for its owner on the session board: questions it waits on, and notes it wants
// them to see. The owner's answer to a question comes back to the session as mail from QUESTION_MAIL_SENDER;
// a note mails nobody, the owner reads it in Orca.
import { BOT_ITEM_LIMITS } from '../bots/bot-items'
import type { BotItemAsk } from '../bots/bot-item-ask'

/**
 * Each kind of entry an agent session keeps for its owner: the namespace of its agent calls, its states,
 * which of them its asker still lists, and the state the owner settles it to.
 */
export const SESSION_BOARD_KIND_SPECS = {
  question: {
    plural: 'questions',
    states: ['open', 'answered', 'removed'],
    // A question stays until the agent removes it, answered or not.
    askerStates: ['open', 'answered'],
    settled: 'answered'
  },
  note: {
    plural: 'notes',
    states: ['open', 'read', 'removed'],
    // A note stays until the owner reads it.
    askerStates: ['open'],
    settled: 'read'
  }
} as const

export type SessionBoardKind = keyof typeof SESSION_BOARD_KIND_SPECS
type StateOf<K extends SessionBoardKind> = (typeof SESSION_BOARD_KIND_SPECS)[K]['states'][number]
export type QuestionState = StateOf<'question'>
export type NoteState = StateOf<'note'>
export type SessionBoardState = QuestionState | NoteState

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

const AGENT_VERBS = ['add', 'update', 'remove', 'list'] as const

/** An agent's own calls act as the session that makes them, so the host verifies that session. */
export const SESSION_BOARD_AGENT_METHOD_NAMES: readonly string[] = Object.values(
  SESSION_BOARD_KIND_SPECS
).flatMap(({ plural }) => AGENT_VERBS.map((verb) => `${plural}.${verb}`))

/** The sender an owner's answer is mailed from. Only Orca writes it. */
export const QUESTION_MAIL_SENDER = 'orca:questions'

/** Who took an entry out of the owner's feed first: the owner (answered, archived unanswered, read) or its agent. */
export type SessionBoardCloser = 'agent' | 'owner'

type SessionBoardEntryBase = {
  id: string
  worktreeId: string | null
  paneKey: string | null
  orcaSessionId: string | null
  title: string
  body: string
  createdAt: number
  updatedAt: number
  /** When it left the feed; a later removal by its agent keeps it. */
  closedAt: number | null
  closedBy: SessionBoardCloser | null
}

export type QuestionEntry = SessionBoardEntryBase & {
  kind: 'question'
  state: QuestionState
  /** The quick replies, as one decision whose prompt is the title. */
  ask: BotItemAsk | null
  answerText: string | null
  /** The agent's words when it removed the question. */
  closeNote: string | null
}

export type NoteEntry = SessionBoardEntryBase & { kind: 'note'; state: NoteState }

export type SessionBoardEntry = QuestionEntry | NoteEntry

/** A question its owner archived without answering, which mails the agent nothing. */
export function isDismissedQuestion(entry: SessionBoardEntry): boolean {
  return (
    entry.kind === 'question' &&
    entry.state === 'removed' &&
    entry.closedBy === 'owner' &&
    entry.answerText === null
  )
}

/** Where the board changed, so a reader of one workspace knows whether to read again; null is any. */
export type SessionBoardChange = Pick<SessionBoardEntry, 'worktreeId'>

/** A change readers of every workspace re-read for. */
export const ANY_WORKSPACE_CHANGE: SessionBoardChange = { worktreeId: null }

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
