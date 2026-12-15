// The owner inbox's table. Created or upgraded in place, so it needs no user_version change; an older build
// makes its own empty table under the legacy name and leaves this one alone.
import type { OrchestrationDb } from '../orchestration-db'
import { REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL } from '../pane-key-match'

const TABLE = 'owner_inbox_entries'
// What builds before the rename called the table.
const LEGACY_TABLE = 'session_board_entries'

const CLOSED_BY_COLUMN = `closed_by TEXT CHECK(closed_by IN ('agent', 'owner'))`

const OWNER_INBOX_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS ${TABLE} (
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
  closed_at        INTEGER,
  ${CLOSED_BY_COLUMN},
  revision         INTEGER NOT NULL DEFAULT 1,
  asker_incarnation TEXT,
  asker_launch_hash TEXT,
  asker_agent      TEXT,
  asker_model      TEXT,
  asker_legacy     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_owner_inbox_entries_worktree_state
  ON ${TABLE}(worktree_id, state);
CREATE INDEX IF NOT EXISTS idx_owner_inbox_entries_pane_suffix
  ON ${TABLE}(${REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL});
CREATE INDEX IF NOT EXISTS idx_owner_inbox_entries_session ON ${TABLE}(orca_session_id);
CREATE INDEX IF NOT EXISTS idx_owner_inbox_entries_archive ON ${TABLE}(closed_at DESC, id);
`

// The rows keep their table; SQLite cannot rename an index, so the schema builds them again by the new names.
const RENAME_LEGACY_TABLE_SQL = `
ALTER TABLE ${LEGACY_TABLE} RENAME TO ${TABLE};
DROP INDEX IF EXISTS idx_session_board_entries_worktree_state;
DROP INDEX IF EXISTS idx_session_board_entries_pane_suffix;
DROP INDEX IF EXISTS idx_session_board_entries_session;
`

/**
 * Gives a table from before closed_by its column. Builds before it marked a question its owner archived
 * unanswered with a fixed close note alone: that becomes the owner's archive. An answer or a read is the
 * owner's, any other removal its agent's. An answer left closed_at unset then, so a closed row lacking it
 * takes its last change, the answer.
 */
const ADD_CLOSED_BY_SQL = `
ALTER TABLE ${TABLE} ADD COLUMN ${CLOSED_BY_COLUMN};
UPDATE ${TABLE} SET closed_by = 'owner', close_note = NULL
  WHERE kind = 'question' AND state = 'removed'
    AND close_note = 'Your owner archived this question without answering.';
UPDATE ${TABLE}
  SET closed_by = CASE WHEN state IN ('answered', 'read') OR answer_text IS NOT NULL THEN 'owner' ELSE 'agent' END,
      closed_at = COALESCE(closed_at, updated_at)
  WHERE state <> 'open' AND closed_by IS NULL;
`

/** Columns a table from before them is given; each is added once. A row that was there when the identity
 *  columns arrived is marked, because only it can have been asked without an identity being recorded. */
const ADDED_COLUMNS = [
  ['revision', 'INTEGER NOT NULL DEFAULT 1'],
  ['asker_incarnation', 'TEXT'],
  ['asker_launch_hash', 'TEXT'],
  ['asker_agent', 'TEXT'],
  ['asker_model', 'TEXT']
] as const
const ADD_LEGACY_MARK_SQL = `
ALTER TABLE ${TABLE} ADD COLUMN asker_legacy INTEGER NOT NULL DEFAULT 0;
UPDATE ${TABLE} SET asker_legacy = 1;
`

function hasTable(db: OrchestrationDb, name: string): boolean {
  return (
    db.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
    undefined
  )
}

/** Brings an older table up to date once, in one write: renamed from the legacy name, then given closed_by,
 *  its revision, the process, launch, agent and model of its asker, and the mark of the rows it found; all or nothing. A
 *  table already current changes nothing. */
export function installOwnerInboxSchema(db: OrchestrationDb): void {
  const existing = hasTable(db, TABLE) ? TABLE : hasTable(db, LEGACY_TABLE) ? LEGACY_TABLE : null
  const upgrade = [
    existing === LEGACY_TABLE ? RENAME_LEGACY_TABLE_SQL : '',
    existing && !db.hasColumn(existing, 'closed_by') ? ADD_CLOSED_BY_SQL : '',
    ...ADDED_COLUMNS.filter(([name]) => existing && !db.hasColumn(existing, name)).map(
      ([name, definition]) => `ALTER TABLE ${TABLE} ADD COLUMN ${name} ${definition};`
    ),
    existing && !db.hasColumn(existing, 'asker_legacy') ? ADD_LEGACY_MARK_SQL : ''
  ].join('')
  if (!upgrade) {
    db.db.exec(OWNER_INBOX_SCHEMA_SQL)
    return
  }
  try {
    db.db.exec(`BEGIN IMMEDIATE;${upgrade}${OWNER_INBOX_SCHEMA_SQL}COMMIT;`)
  } catch (error) {
    // A failed step leaves the write open; undo it all so the table is as it was.
    try {
      db.db.exec('ROLLBACK')
    } catch {
      // Nothing was open: BEGIN itself failed.
    }
    throw error
  }
}
