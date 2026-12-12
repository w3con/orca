// What the owner is asked, or told, from an agent session: one row per question or note, kept after the
// agent removes it. Reset leaves these rows: they are the owner's, not orchestration work.
import type { BotItemAsk } from '../../../../../shared/bots/bot-item-ask'
import type {
  SessionBoardEntry,
  SessionBoardKind,
  SessionBoardState
} from '../../../../../shared/session-board/session-board-entry'
import { OrchestrationError } from '../../orchestration-error'
import { generateId } from '../generated-id'
import type { OrchestrationDb } from '../orchestration-db'
import { REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL } from '../pane-key-match'
import {
  attachSessionBoardOwnerStore,
  type SessionBoardOwnerStoreMethods
} from './session-board-owner-store'
import {
  ownedBy,
  parseAsk,
  selectEntries,
  toEntry,
  type SessionBoardAsker,
  type SessionBoardRow
} from './session-board-entry-rows'

const SESSION_BOARD_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS session_board_entries (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL CHECK(kind IN ('question', 'note')),
  worktree_id      TEXT,
  pane_key         TEXT,
  orca_session_id  TEXT,
  title            TEXT NOT NULL,
  body             TEXT NOT NULL DEFAULT '',
  ask_json         TEXT,
  state            TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open', 'answered', 'removed', 'read')),
  answer_text      TEXT,
  close_note       TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  closed_at        INTEGER
);
CREATE INDEX IF NOT EXISTS idx_session_board_entries_worktree_state
  ON session_board_entries(worktree_id, state);
CREATE INDEX IF NOT EXISTS idx_session_board_entries_pane_suffix
  ON session_board_entries(${REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL});
CREATE INDEX IF NOT EXISTS idx_session_board_entries_session ON session_board_entries(orca_session_id);
`

/** Creates only, so it needs no user_version change and older builds ignore the table. */
export function installSessionBoardSchema({ db }: Pick<OrchestrationDb, 'db'>): void {
  db.exec(SESSION_BOARD_SCHEMA_SQL)
}

export function addSessionBoardEntry(
  this: OrchestrationDb,
  entry: {
    kind: SessionBoardKind
    asker: SessionBoardAsker
    title: string
    body: string
    ask?: BotItemAsk
  }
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
      entry.ask ? JSON.stringify(entry.ask) : null,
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

// What an asker still sees of its own entries: a question stays until it removes it, a note until the
// owner reads it.
const ASKER_STATES: Record<SessionBoardKind, readonly SessionBoardState[]> = {
  question: ['open', 'answered'],
  note: ['open']
}
const ASKER_STATES_WITH_CLOSED: Record<SessionBoardKind, readonly SessionBoardState[]> = {
  question: ['open', 'answered', 'removed'],
  note: ['open', 'read', 'removed']
}

/** The asker's own entries of a kind; `all` adds the ones that are closed: removed, and read notes. */
export function listSessionBoardEntriesForAsker(
  this: OrchestrationDb,
  kind: SessionBoardKind,
  asker: SessionBoardAsker,
  { all = false }: { all?: boolean } = {}
): SessionBoardEntry[] {
  const states = (all ? ASKER_STATES_WITH_CLOSED : ASKER_STATES)[kind]
  return selectEntries(this, { kind, states, session: asker }).map(toEntry)
}

// The owner may delete a settled entry from the archive, so a removal names that end first.
const GONE_FROM_ARCHIVE: Record<SessionBoardKind, string> = {
  question: 'it may already be answered and deleted from the Inbox archive; nothing more to do.',
  note: 'it may already be read and deleted from the Inbox archive; nothing more to do.'
}

function entryNotFound(kind: SessionBoardKind, id: string, removing = false): OrchestrationError {
  const message = removing
    ? `No ${kind} ${id} in your Inbox entries: ${GONE_FROM_ARCHIVE[kind]}`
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

/** The asker's own entry, now removed; removing it again changes nothing. */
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
         SET state = 'removed', close_note = ?, updated_at = ?, closed_at = ?
         WHERE id = ?`
      )
      .run(note ?? null, now, now, id)
  }
  return this.getSessionBoardEntry(id)!
}

/**
 * New words for the asker's own entry while the owner has not dealt with it. Options replace the whole ask,
 * and a question's one decision always carries its title, so a new title follows into an ask it has.
 */
export function updateSessionBoardEntry(
  this: OrchestrationDb,
  kind: SessionBoardKind,
  id: string,
  asker: SessionBoardAsker,
  change: { title?: string; body?: string; ask?: BotItemAsk }
): SessionBoardEntry {
  const row = ownEntryRow(this, kind, id, asker)
  if (row.state !== 'open') {
    throw new OrchestrationError(
      `${kind}_not_open`,
      `The ${kind} ${id} is already ${row.state}, so it can no longer change; add a new one instead.`,
      { effectsApplied: false }
    )
  }
  const title = change.title ?? row.title
  const ask = change.ask ?? (change.title === undefined ? null : parseAsk(row.ask_json))
  const first = ask?.questions[0]
  if (first && (change.ask || first.prompt === row.title)) {
    first.prompt = title
  }
  this.db
    .prepare(
      `UPDATE session_board_entries SET title = ?, body = ?, ask_json = ?, updated_at = ? WHERE id = ?`
    )
    .run(title, change.body ?? row.body, ask ? JSON.stringify(ask) : row.ask_json, Date.now(), id)
  return this.getSessionBoardEntry(id)!
}

/** First answer wins: a waiting question takes it, the same text again is a no-op, any other is refused. */
export function answerSessionBoardQuestion(
  this: OrchestrationDb,
  id: string,
  text: string
): { entry: SessionBoardEntry; first: boolean } {
  const claimed = this.db
    .prepare(
      `UPDATE session_board_entries SET state = 'answered', answer_text = ?, updated_at = ?
       WHERE id = ? AND kind = 'question' AND state = 'open'`
    )
    .run(text, Date.now(), id)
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
