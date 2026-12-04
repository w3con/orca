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
import {
  isEquivalentPaneKey,
  paneKeyMatchSuffix,
  REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL
} from '../pane-key-match'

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

type SessionBoardRow = {
  id: string
  kind: SessionBoardKind
  worktree_id: string | null
  pane_key: string | null
  orca_session_id: string | null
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

type SessionRef = Pick<SessionBoardAsker, 'paneKey' | 'orcaSessionId'>

function ownedBy(row: SessionBoardRow, session: SessionRef): boolean {
  return (
    (session.paneKey !== null &&
      row.pane_key !== null &&
      isEquivalentPaneKey(row.pane_key, session.paneKey)) ||
    (session.orcaSessionId !== null && row.orca_session_id === session.orcaSessionId)
  )
}

function selectQuestions(
  db: OrchestrationDb,
  query: {
    states: readonly SessionBoardState[]
    worktreeId?: string
    // Absent: any session. Present with neither key: no session.
    session?: SessionRef
  }
): SessionBoardRow[] {
  const where = ["kind = 'question'", `state IN (${query.states.map(() => '?').join(', ')})`]
  const args: string[] = [...query.states]
  if (query.worktreeId !== undefined) {
    where.push('worktree_id = ?')
    args.push(query.worktreeId)
  }
  const { session } = query
  if (session) {
    const candidates: string[] = []
    if (session.paneKey !== null) {
      candidates.push(`${REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL} = ?`)
      args.push(paneKeyMatchSuffix(session.paneKey))
    }
    if (session.orcaSessionId !== null) {
      candidates.push('orca_session_id = ?')
      args.push(session.orcaSessionId)
    }
    if (candidates.length === 0) {
      return []
    }
    where.push(`(${candidates.join(' OR ')})`)
  }
  const rows = db.db
    .prepare(
      `SELECT * FROM session_board_entries WHERE ${where.join(' AND ')} ORDER BY created_at, rowid`
    )
    .all(...args)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * of a table this file creates returns SessionBoardRow.
  const found = rows as SessionBoardRow[]
  // The suffix only narrows; a pane key is the same pane when its leaf is.
  return session ? found.filter((row) => ownedBy(row, session)) : found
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

/** The asker's own questions: waiting and answered ones, and removed ones with `includeRemoved`. */
export function listSessionBoardQuestionsForAsker(
  this: OrchestrationDb,
  asker: SessionBoardAsker,
  { includeRemoved = false }: { includeRemoved?: boolean } = {}
): SessionBoardEntry[] {
  const states: SessionBoardState[] = includeRemoved
    ? ['open', 'answered', 'removed']
    : ['open', 'answered']
  return selectQuestions(this, { states, session: asker }).map(toEntry)
}

/** What the owner sees of a session or workspace: the questions still waiting for an answer. */
export function listSessionBoardQuestionsForSession(
  this: OrchestrationDb,
  filter: SessionBoardFilter
): SessionBoardEntry[] {
  const bySession = filter.paneKey !== undefined || filter.orcaSessionId !== undefined
  return selectQuestions(this, {
    states: ['open'],
    worktreeId: filter.worktreeId,
    session: bySession
      ? { paneKey: filter.paneKey ?? null, orcaSessionId: filter.orcaSessionId ?? null }
      : undefined
  }).map(toEntry)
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
