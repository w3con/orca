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
  ${CLOSED_BY_COLUMN}
);
CREATE INDEX IF NOT EXISTS idx_owner_inbox_entries_worktree_state
  ON ${TABLE}(worktree_id, state);
CREATE INDEX IF NOT EXISTS idx_owner_inbox_entries_pane_suffix
  ON ${TABLE}(${REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL});
CREATE INDEX IF NOT EXISTS idx_owner_inbox_entries_session ON ${TABLE}(orca_session_id);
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

function hasTable(db: OrchestrationDb, name: string): boolean {
  return (
    db.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
    undefined
  )
}

/** Brings an older table up to date once, in one write: renamed from the legacy name, then given closed_by. */
export function installOwnerInboxSchema(db: OrchestrationDb): void {
  const existing = hasTable(db, TABLE) ? TABLE : hasTable(db, LEGACY_TABLE) ? LEGACY_TABLE : null
  const upgrade = [
    existing === LEGACY_TABLE ? RENAME_LEGACY_TABLE_SQL : '',
    existing && !db.hasColumn(existing, 'closed_by') ? ADD_CLOSED_BY_SQL : ''
  ].join('')
  db.db.exec(
    upgrade ? `BEGIN IMMEDIATE;${upgrade}${OWNER_INBOX_SCHEMA_SQL}COMMIT;` : OWNER_INBOX_SCHEMA_SQL
  )
}
