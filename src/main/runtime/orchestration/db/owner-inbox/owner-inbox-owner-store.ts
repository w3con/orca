// What the owner's Orca reads of the owner inbox: the feed and archive, reading notes, and deleting archived entries.
import type {
  NoteEntry,
  QuestionEntry,
  OwnerInboxEntry,
  OwnerInboxList
} from '../../../../../shared/owner-inbox/owner-inbox-entry'
import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'
import { questionChanged } from './owner-inbox-question-changed'
import {
  selectEntries,
  toEntry,
  type OwnerInboxFilter,
  type OwnerInboxRow,
  type SessionRef
} from './owner-inbox-entry-rows'

function sessionOf(filter: OwnerInboxFilter): SessionRef | undefined {
  return filter.paneKey !== undefined || filter.orcaSessionId !== undefined
    ? { paneKey: filter.paneKey ?? null, orcaSessionId: filter.orcaSessionId ?? null }
    : undefined
}

/**
 * What the owner sees of a session or workspace. The feed is what still needs them: questions waiting for
 * an answer and notes not yet read, oldest first. The archive is what they dealt with, or the agent took
 * back, newest closed first (then by id) and cut to `archiveLimit`.
 */
export function listOwnerInbox(
  this: OrchestrationDb,
  filter: OwnerInboxFilter,
  archiveLimit: number
): OwnerInboxList {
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

/** A note the owner reads is closed. Reading it again changes nothing; a question or a removed note is refused. */
export function markOwnerInboxNoteRead(
  this: OrchestrationDb,
  id: string
): { entry: NoteEntry; changed: boolean } {
  const now = Date.now()
  const marked = this.db
    .prepare(
      `UPDATE owner_inbox_entries SET state = 'read', updated_at = ?, closed_at = ?, closed_by = 'owner'
       WHERE id = ? AND kind = 'note' AND state = 'open'`
    )
    .run(now, now, id)
  const entry = this.getOwnerInboxEntry(id)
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
export function markOwnerInboxNotesRead(
  this: OrchestrationDb,
  ids: readonly string[]
): OwnerInboxEntry[] {
  const now = Date.now()
  const rows = this.db
    .prepare(
      `UPDATE owner_inbox_entries SET state = 'read', updated_at = ?, closed_at = ?, closed_by = 'owner'
       WHERE kind = 'note' AND state = 'open' AND id IN (SELECT value FROM json_each(?))
       RETURNING *`
    )
    .all(now, now, JSON.stringify(ids))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: RETURNING * of the table this store owns returns OwnerInboxRow.
  return (rows as OwnerInboxRow[]).map(toEntry)
}

/**
 * A question the owner archives without answering is removed by them, so it never mails the agent.
 * Dismissing a removed question changes nothing; an answered question or a note is refused, and so is an
 * open question whose wording changed since the owner read `revision`.
 */
export function dismissOwnerInboxQuestion(
  this: OrchestrationDb,
  id: string,
  revision: number
): { entry: QuestionEntry; changed: boolean } {
  const now = Date.now()
  const dismissed = this.db
    .prepare(
      `UPDATE owner_inbox_entries
       SET state = 'removed', updated_at = ?, closed_at = ?, closed_by = 'owner'
       WHERE id = ? AND kind = 'question' AND state = 'open' AND revision = ?`
    )
    .run(now, now, id, revision)
  const entry = this.getOwnerInboxEntry(id)
  if (!entry || entry.kind !== 'question') {
    throw new OrchestrationError('question_not_found', `No question ${id} was found.`, {
      effectsApplied: false
    })
  }
  if (entry.state === 'open' && dismissed.changes === 0) {
    throw questionChanged(entry)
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
export function deleteOwnerInboxArchivedEntries(
  this: OrchestrationDb,
  ids: readonly string[]
): number {
  return Number(
    this.db
      .prepare(
        `DELETE FROM owner_inbox_entries
       WHERE ${ARCHIVED} AND id IN (SELECT value FROM json_each(?))`
      )
      .run(JSON.stringify(ids)).changes
  )
}

/** Deletes archived entries closed before `cutoff`; returns how many went. */
export function deleteOwnerInboxArchivedBefore(this: OrchestrationDb, cutoff: number): number {
  return Number(
    this.db
      .prepare(
        `DELETE FROM owner_inbox_entries
       WHERE ${ARCHIVED} AND closed_at < ?`
      )
      .run(cutoff).changes
  )
}

export type OwnerInboxOwnerStoreMethods = {
  listOwnerInbox: typeof listOwnerInbox
  markOwnerInboxNoteRead: typeof markOwnerInboxNoteRead
  markOwnerInboxNotesRead: typeof markOwnerInboxNotesRead
  dismissOwnerInboxQuestion: typeof dismissOwnerInboxQuestion
  deleteOwnerInboxArchivedEntries: typeof deleteOwnerInboxArchivedEntries
  deleteOwnerInboxArchivedBefore: typeof deleteOwnerInboxArchivedBefore
}

export function attachOwnerInboxOwnerStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    listOwnerInbox,
    markOwnerInboxNoteRead,
    markOwnerInboxNotesRead,
    dismissOwnerInboxQuestion,
    deleteOwnerInboxArchivedEntries,
    deleteOwnerInboxArchivedBefore
  })
}
