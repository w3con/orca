// What the owner's Orca reads of the session board: the feed and archive, the badge count, and reading notes.
import {
  QUESTION_DISMISSED_NOTE,
  type SessionBoardCount,
  type SessionBoardEntry,
  type SessionBoardKind,
  type SessionBoardOwnerList
} from '../../../../../shared/session-board/session-board-entry'
import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'
import {
  selectEntries,
  toEntry,
  type SessionBoardFilter,
  type SessionBoardRow,
  type SessionRef
} from './session-board-entry-rows'

function sessionOf(filter: SessionBoardFilter): SessionRef | undefined {
  return filter.paneKey !== undefined || filter.orcaSessionId !== undefined
    ? { paneKey: filter.paneKey ?? null, orcaSessionId: filter.orcaSessionId ?? null }
    : undefined
}

/**
 * What the owner sees of a session or workspace. The feed is what still needs them: questions waiting for
 * an answer and notes not yet read, oldest first. The archive is what they dealt with, or the agent took
 * back, newest first and cut to `archiveLimit`.
 */
export function listSessionBoardForOwner(
  this: OrchestrationDb,
  filter: SessionBoardFilter,
  archiveLimit: number
): SessionBoardOwnerList {
  const where = { worktreeId: filter.worktreeId, session: sessionOf(filter) }
  const feed = selectEntries(this, { ...where, states: ['open'] }).map(toEntry)
  // One more than the limit shows whether older entries were left out.
  const closed = selectEntries(this, {
    ...where,
    states: ['answered', 'removed', 'read'],
    newestFirst: true,
    limit: archiveLimit + 1
  }).map(toEntry)
  return {
    feed,
    archive: closed.slice(0, archiveLimit),
    archiveLimit,
    archiveTruncated: closed.length > archiveLimit
  }
}

/** Questions waiting and notes unread across all sessions; scoped to one workspace when worktreeId is given. */
export function countSessionBoardOpenEntries(
  this: OrchestrationDb,
  worktreeId?: string
): SessionBoardCount {
  const found = this.db
    .prepare(
      worktreeId
        ? `SELECT kind, COUNT(*) AS n FROM session_board_entries WHERE worktree_id = ? AND state = 'open' GROUP BY kind`
        : `SELECT kind, COUNT(*) AS n FROM session_board_entries WHERE state = 'open' GROUP BY kind`
    )
    .all(...(worktreeId ? [worktreeId] : []))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query above selects exactly these two columns.
  const rows = found as { kind: SessionBoardKind; n: number }[]
  const counts = new Map(rows.map((row) => [row.kind, row.n]))
  return { openQuestions: counts.get('question') ?? 0, unreadNotes: counts.get('note') ?? 0 }
}

/** A note the owner reads is closed. Reading it again changes nothing; a question or a removed note is refused. */
export function markSessionBoardNoteRead(
  this: OrchestrationDb,
  id: string
): { entry: SessionBoardEntry; changed: boolean } {
  const now = Date.now()
  const marked = this.db
    .prepare(
      `UPDATE session_board_entries SET state = 'read', updated_at = ?, closed_at = ?
       WHERE id = ? AND kind = 'note' AND state = 'open'`
    )
    .run(now, now, id)
  const entry = this.getSessionBoardEntry(id)
  if (!entry || entry.kind !== 'note') {
    throw new OrchestrationError('note_not_found', `No note ${id} was found.`, {
      effectsApplied: false
    })
  }
  if (marked.changes === 1 || entry.state === 'read') {
    return { entry, changed: marked.changes === 1 }
  }
  throw new OrchestrationError('note_removed', `The note ${id} was taken back by its agent.`, {
    effectsApplied: false
  })
}

/** Reads the unread notes among `ids` into the archive; questions and closed entries stay as they are. Returns the notes read. */
export function markSessionBoardNotesRead(
  this: OrchestrationDb,
  ids: readonly string[]
): SessionBoardEntry[] {
  const now = Date.now()
  const rows = this.db
    .prepare(
      `UPDATE session_board_entries SET state = 'read', updated_at = ?, closed_at = ?
       WHERE kind = 'note' AND state = 'open' AND id IN (SELECT value FROM json_each(?))
       RETURNING *`
    )
    .all(now, now, JSON.stringify(ids))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: RETURNING * of the table this store owns returns SessionBoardRow.
  return (rows as SessionBoardRow[]).map(toEntry)
}

/**
 * A question the owner archives without answering is removed with a fixed close note, so it never mails the
 * agent. Dismissing a removed question changes nothing; an answered question or a note is refused.
 */
export function dismissSessionBoardQuestion(
  this: OrchestrationDb,
  id: string
): { entry: SessionBoardEntry; changed: boolean } {
  const now = Date.now()
  const dismissed = this.db
    .prepare(
      `UPDATE session_board_entries
       SET state = 'removed', close_note = ?, updated_at = ?, closed_at = ?
       WHERE id = ? AND kind = 'question' AND state = 'open'`
    )
    .run(QUESTION_DISMISSED_NOTE, now, now, id)
  const entry = this.getSessionBoardEntry(id)
  if (!entry || entry.kind !== 'question') {
    throw new OrchestrationError('question_not_found', `No question ${id} was found.`, {
      effectsApplied: false
    })
  }
  if (entry.state === 'answered') {
    throw new OrchestrationError('question_not_open', `The question ${id} is already answered.`, {
      effectsApplied: false
    })
  }
  return { entry, changed: dismissed.changes === 1 }
}

// The guard every delete shares: what still waits for the owner is never deleted.
const ARCHIVED = `state <> 'open'`

/** Deletes the archived entries among `ids`, the owner's Inbox records only; returns how many went. */
export function deleteSessionBoardArchivedEntries(
  this: OrchestrationDb,
  ids: readonly string[]
): number {
  return Number(
    this.db
      .prepare(
        `DELETE FROM session_board_entries
       WHERE ${ARCHIVED} AND id IN (SELECT value FROM json_each(?))`
      )
      .run(JSON.stringify(ids)).changes
  )
}

/** Deletes archived entries closed (or, lacking that, last changed) before `cutoff`; returns how many went. */
export function deleteSessionBoardArchivedBefore(this: OrchestrationDb, cutoff: number): number {
  return Number(
    this.db
      .prepare(
        `DELETE FROM session_board_entries
       WHERE ${ARCHIVED} AND COALESCE(closed_at, updated_at) < ?`
      )
      .run(cutoff).changes
  )
}

export type SessionBoardOwnerStoreMethods = {
  listSessionBoardForOwner: typeof listSessionBoardForOwner
  countSessionBoardOpenEntries: typeof countSessionBoardOpenEntries
  markSessionBoardNoteRead: typeof markSessionBoardNoteRead
  markSessionBoardNotesRead: typeof markSessionBoardNotesRead
  dismissSessionBoardQuestion: typeof dismissSessionBoardQuestion
  deleteSessionBoardArchivedEntries: typeof deleteSessionBoardArchivedEntries
  deleteSessionBoardArchivedBefore: typeof deleteSessionBoardArchivedBefore
}

export function attachSessionBoardOwnerStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    listSessionBoardForOwner,
    countSessionBoardOpenEntries,
    markSessionBoardNoteRead,
    markSessionBoardNotesRead,
    dismissSessionBoardQuestion,
    deleteSessionBoardArchivedEntries,
    deleteSessionBoardArchivedBefore
  })
}
