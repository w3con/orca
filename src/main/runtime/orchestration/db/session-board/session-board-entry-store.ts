// What the owner is asked, or told, from an agent session: one row per question or note, kept after the
// agent removes it. Reset leaves these rows: they are the owner's, not orchestration work.
import { BotItemAskSchema, type BotItemAsk } from '../../../../../shared/bots/bot-item-ask'
import type {
  SessionBoardEntry,
  SessionBoardKind,
  SessionBoardState
} from '../../../../../shared/session-board/session-board-entry'
import { OrchestrationError } from '../../orchestration-error'
import { generateId } from '../generated-id'
import type { OrchestrationDb } from '../orchestration-db'
import { isEquivalentPaneKey } from '../pane-key-match'

export const SESSION_BOARD_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS session_board_entries (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL CHECK(kind IN ('question', 'note')),
  worktree_id      TEXT,
  pane_key         TEXT,
  orca_session_id  TEXT,
  terminal_handle  TEXT,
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
CREATE INDEX IF NOT EXISTS idx_session_board_entries_pane ON session_board_entries(pane_key);
CREATE INDEX IF NOT EXISTS idx_session_board_entries_session ON session_board_entries(orca_session_id);
`

type SessionBoardRow = {
  id: string
  kind: SessionBoardKind
  worktree_id: string | null
  pane_key: string | null
  orca_session_id: string | null
  terminal_handle: string | null
  title: string
  body: string
  ask_json: string | null
  state: SessionBoardState
  answer_text: string | null
  close_note: string | null
  created_at: number
  updated_at: number
  closed_at: number | null
}

/** Who wrote an entry: the pane it runs in, or the chat session it is. */
export type SessionBoardAsker = {
  worktreeId: string | null
  paneKey: string | null
  orcaSessionId: string | null
  terminalHandle: string | null
}

export type SessionBoardFilter = {
  paneKey?: string
  orcaSessionId?: string
  worktreeId?: string
}

function parseAsk(json: string | null): BotItemAsk | null {
  if (!json) {
    return null
  }
  try {
    const parsed = BotItemAskSchema.safeParse(JSON.parse(json))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function toEntry(row: SessionBoardRow): SessionBoardEntry {
  return {
    id: row.id,
    kind: row.kind,
    worktreeId: row.worktree_id,
    paneKey: row.pane_key,
    orcaSessionId: row.orca_session_id,
    terminalHandle: row.terminal_handle,
    title: row.title,
    body: row.body,
    ask: parseAsk(row.ask_json),
    state: row.state,
    answerText: row.answer_text,
    closeNote: row.close_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at
  }
}

function ownedBy(row: SessionBoardRow, asker: SessionBoardAsker): boolean {
  return (
    (asker.paneKey !== null &&
      row.pane_key !== null &&
      isEquivalentPaneKey(row.pane_key, asker.paneKey)) ||
    (asker.orcaSessionId !== null && row.orca_session_id === asker.orcaSessionId)
  )
}

function selectEntries(
  db: OrchestrationDb,
  states: readonly SessionBoardState[],
  kind: SessionBoardKind
): SessionBoardRow[] {
  const rows = db.db
    .prepare(
      `SELECT * FROM session_board_entries
       WHERE kind = ? AND state IN (${states.map(() => '?').join(', ')})
       ORDER BY created_at, rowid`
    )
    .all(kind, ...states)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * of a table this file creates returns SessionBoardRow.
  return rows as SessionBoardRow[]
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
         id, kind, worktree_id, pane_key, orca_session_id, terminal_handle,
         title, body, ask_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      entry.kind,
      asker.worktreeId,
      asker.paneKey,
      asker.orcaSessionId,
      asker.terminalHandle,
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

/** The asker's own questions: waiting and answered ones, and removed ones with `includeRemoved`. */
export function listSessionBoardQuestionsForAsker(
  this: OrchestrationDb,
  asker: SessionBoardAsker,
  { includeRemoved = false }: { includeRemoved?: boolean } = {}
): SessionBoardEntry[] {
  const states: SessionBoardState[] = includeRemoved
    ? ['open', 'answered', 'removed']
    : ['open', 'answered']
  return selectEntries(this, states, 'question')
    .filter((row) => ownedBy(row, asker))
    .map(toEntry)
}

/** What the owner sees of a session or workspace: questions waiting and answered, not yet removed. */
export function listSessionBoardQuestionsForSession(
  this: OrchestrationDb,
  filter: SessionBoardFilter
): SessionBoardEntry[] {
  const bySession = filter.paneKey !== undefined || filter.orcaSessionId !== undefined
  const inSession = (row: SessionBoardRow): boolean =>
    (filter.paneKey !== undefined &&
      row.pane_key !== null &&
      isEquivalentPaneKey(row.pane_key, filter.paneKey)) ||
    (filter.orcaSessionId !== undefined && row.orca_session_id === filter.orcaSessionId)
  return selectEntries(this, ['open', 'answered'], 'question')
    .filter(
      (row) =>
        (filter.worktreeId === undefined || row.worktree_id === filter.worktreeId) &&
        (!bySession || inSession(row))
    )
    .map(toEntry)
}

function questionNotFound(id: string): OrchestrationError {
  return new OrchestrationError('question_not_found', `No question ${id} of yours was found.`, {
    effectsApplied: false
  })
}

/** The asker's own question, now removed; removing it again changes nothing. */
export function removeSessionBoardQuestion(
  this: OrchestrationDb,
  id: string,
  asker: SessionBoardAsker,
  note: string | undefined
): SessionBoardEntry {
  const found = this.db
    .prepare("SELECT * FROM session_board_entries WHERE id = ? AND kind = 'question'")
    .get(id)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * of a table this file creates returns SessionBoardRow or nothing.
  const row = found as SessionBoardRow | undefined
  // A question of another session reads as absent, so ids leak nothing.
  if (!row || !ownedBy(row, asker)) {
    throw questionNotFound(id)
  }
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

export type SessionBoardEntryStoreMethods = {
  addSessionBoardEntry: typeof addSessionBoardEntry
  getSessionBoardEntry: typeof getSessionBoardEntry
  listSessionBoardQuestionsForAsker: typeof listSessionBoardQuestionsForAsker
  listSessionBoardQuestionsForSession: typeof listSessionBoardQuestionsForSession
  removeSessionBoardQuestion: typeof removeSessionBoardQuestion
  answerSessionBoardQuestion: typeof answerSessionBoardQuestion
}

export function attachSessionBoardEntryStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    addSessionBoardEntry,
    getSessionBoardEntry,
    listSessionBoardQuestionsForAsker,
    listSessionBoardQuestionsForSession,
    removeSessionBoardQuestion,
    answerSessionBoardQuestion
  })
}
