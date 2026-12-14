// What the owner is asked, or told, from an agent session: one row per question or note, kept after the
// agent removes it. Reset leaves these rows: they are the owner's, not orchestration work.
import type { QuestionReplies } from '../../../../../shared/rpc-contract/session-questions-params'
import {
  SESSION_BOARD_KIND_SPECS,
  type QuestionEntry,
  type SessionBoardEntry,
  type SessionBoardKind
} from '../../../../../shared/session-board/session-board-entry'
import { OrchestrationError } from '../../orchestration-error'
import { generateId } from '../generated-id'
import type { OrchestrationDb } from '../orchestration-db'
import {
  attachSessionBoardOwnerStore,
  type SessionBoardOwnerStoreMethods
} from './session-board-owner-store'
import {
  ownedBy,
  selectEntries,
  toEntry,
  type SessionBoardAsker,
  type SessionBoardRow
} from './session-board-entry-rows'

/** An entry's words as its agent writes them; only a question has quick replies. */
export type SessionBoardWords = { title?: string; body?: string; replies?: QuestionReplies }

export function addSessionBoardEntry(
  this: OrchestrationDb,
  entry: { kind: SessionBoardKind; asker: SessionBoardAsker; title: string; body: string } & Pick<
    SessionBoardWords,
    'replies'
  >
): SessionBoardEntry {
  const id = generateId(entry.kind)
  const now = Date.now()
  const { asker } = entry
  this.db
    .prepare(
      `INSERT INTO session_board_entries (
         id, kind, worktree_id, pane_key, orca_session_id,
         title, body, ask_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      entry.kind,
      asker.worktreeId,
      asker.paneKey,
      asker.orcaSessionId,
      entry.title,
      entry.body,
      entry.replies ? JSON.stringify(entry.replies) : null,
      now,
      now
    )
  return this.getSessionBoardEntry(id)!
}

export function getSessionBoardEntry(
  this: OrchestrationDb,
  id: string
): SessionBoardEntry | undefined {
  const row = this.db.prepare('SELECT * FROM session_board_entries WHERE id = ?').get(id)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * of a table this file creates returns SessionBoardRow or nothing.
  return row ? toEntry(row as SessionBoardRow) : undefined
}

/** The asker's own entries of a kind; `all` adds the closed ones its asker no longer sees. */
export function listSessionBoardEntriesForAsker(
  this: OrchestrationDb,
  kind: SessionBoardKind,
  asker: SessionBoardAsker,
  { all = false }: { all?: boolean } = {}
): SessionBoardEntry[] {
  const spec = SESSION_BOARD_KIND_SPECS[kind]
  const states = all ? spec.states : spec.askerStates
  return selectEntries(this, { kind, states, session: asker }).map(toEntry)
}

function entryNotFound(kind: SessionBoardKind, id: string, removing = false): OrchestrationError {
  // The owner may delete a settled entry from the archive, so a removal names that end first.
  const message = removing
    ? `No ${kind} ${id} in your Inbox entries: it may already be ${SESSION_BOARD_KIND_SPECS[kind].settled} and deleted from the Inbox archive; nothing more to do.`
    : `No ${kind} ${id} of yours was found.`
  return new OrchestrationError(`${kind}_not_found`, message, { effectsApplied: false })
}

/** The asker's own entry of a kind. Another session's reads as absent, so ids leak nothing. */
function ownEntryRow(
  db: OrchestrationDb,
  kind: SessionBoardKind,
  id: string,
  asker: SessionBoardAsker,
  removing = false
): SessionBoardRow {
  const found = db.db
    .prepare('SELECT * FROM session_board_entries WHERE id = ? AND kind = ?')
    .get(id, kind)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * of a table this file creates returns SessionBoardRow or nothing.
  const row = found as SessionBoardRow | undefined
  if (!row || !ownedBy(row, asker)) {
    throw entryNotFound(kind, id, removing)
  }
  return row
}

/** The asker's own entry, now removed; when it already left the feed, when and by whom stays. Removing it
 *  again changes nothing. */
export function removeSessionBoardEntry(
  this: OrchestrationDb,
  kind: SessionBoardKind,
  id: string,
  asker: SessionBoardAsker,
  note: string | undefined
): SessionBoardEntry {
  const row = ownEntryRow(this, kind, id, asker, true)
  if (row.state !== 'removed') {
    const now = Date.now()
    this.db
      .prepare(
        `UPDATE session_board_entries
         SET state = 'removed', close_note = ?, updated_at = ?,
             closed_at = COALESCE(closed_at, ?), closed_by = COALESCE(closed_by, 'agent')
         WHERE id = ?`
      )
      .run(note ?? null, now, now, id)
  }
  return this.getSessionBoardEntry(id)!
}

/** New words for the asker's own entry while the owner has not dealt with it; replies replace them all. */
export function updateSessionBoardEntry(
  this: OrchestrationDb,
  kind: SessionBoardKind,
  id: string,
  asker: SessionBoardAsker,
  change: SessionBoardWords
): SessionBoardEntry {
  const row = ownEntryRow(this, kind, id, asker)
  if (row.state !== 'open') {
    throw new OrchestrationError(
      `${kind}_not_open`,
      `The ${kind} ${id} is already ${row.state}, so it can no longer change; add a new one instead.`,
      { effectsApplied: false }
    )
  }
  this.db
    .prepare(
      `UPDATE session_board_entries SET title = ?, body = ?, ask_json = ?, updated_at = ? WHERE id = ?`
    )
    .run(
      change.title ?? row.title,
      change.body ?? row.body,
      change.replies ? JSON.stringify(change.replies) : row.ask_json,
      Date.now(),
      id
    )
  return this.getSessionBoardEntry(id)!
}

/** First answer wins and closes the question: a waiting question takes it, the same text again is a
 *  no-op, any other is refused. */
export function answerSessionBoardQuestion(
  this: OrchestrationDb,
  id: string,
  text: string
): { entry: QuestionEntry; first: boolean } {
  const now = Date.now()
  const claimed = this.db
    .prepare(
      `UPDATE session_board_entries
       SET state = 'answered', answer_text = ?, updated_at = ?, closed_at = ?, closed_by = 'owner'
       WHERE id = ? AND kind = 'question' AND state = 'open'`
    )
    .run(text, now, now, id)
  const entry = this.getSessionBoardEntry(id)
  if (!entry || entry.kind !== 'question') {
    throw new OrchestrationError('question_not_found', `No question ${id} was found.`, {
      effectsApplied: false
    })
  }
  if (claimed.changes === 1) {
    return { entry, first: true }
  }
  if (entry.state === 'answered' && entry.answerText === text) {
    return { entry, first: false }
  }
  throw new OrchestrationError(
    'answer_conflict',
    `Question ${id} is already ${entry.state}${entry.answerText ? ` with answer: ${entry.answerText}` : ''}.`,
    { questionId: id, state: entry.state, answer: entry.answerText }
  )
}

export type SessionBoardEntryStoreMethods = SessionBoardOwnerStoreMethods & {
  addSessionBoardEntry: typeof addSessionBoardEntry
  getSessionBoardEntry: typeof getSessionBoardEntry
  listSessionBoardEntriesForAsker: typeof listSessionBoardEntriesForAsker
  removeSessionBoardEntry: typeof removeSessionBoardEntry
  updateSessionBoardEntry: typeof updateSessionBoardEntry
  answerSessionBoardQuestion: typeof answerSessionBoardQuestion
}

export function attachSessionBoardEntryStore(ctor: { prototype: object }): void {
  attachSessionBoardOwnerStore(ctor)
  Object.assign(ctor.prototype, {
    addSessionBoardEntry,
    getSessionBoardEntry,
    listSessionBoardEntriesForAsker,
    removeSessionBoardEntry,
    updateSessionBoardEntry,
    answerSessionBoardQuestion
  })
}
