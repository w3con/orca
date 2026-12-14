// The session board's table. Created only, so it needs no user_version change and older builds ignore it.
import type { OrchestrationDb } from '../orchestration-db'
import { REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL } from '../pane-key-match'

const CLOSED_BY_COLUMN = `closed_by TEXT CHECK(closed_by IN ('agent', 'owner'))`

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
  closed_at        INTEGER,
  ${CLOSED_BY_COLUMN}
);
CREATE INDEX IF NOT EXISTS idx_session_board_entries_worktree_state
  ON session_board_entries(worktree_id, state);
CREATE INDEX IF NOT EXISTS idx_session_board_entries_pane_suffix
  ON session_board_entries(${REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL});
CREATE INDEX IF NOT EXISTS idx_session_board_entries_session ON session_board_entries(orca_session_id);
`

/**
 * Gives a table from before closed_by its column, once, in one write. Builds before it marked a question
 * its owner archived unanswered with a fixed close note alone: that becomes the owner's archive. An answer
 * or a read is the owner's, any other removal its agent's. An answer left closed_at unset then, so a closed
 * row lacking it takes its last change, the answer.
 */
const ADD_CLOSED_BY_SQL = `
BEGIN IMMEDIATE;
ALTER TABLE session_board_entries ADD COLUMN ${CLOSED_BY_COLUMN};
UPDATE session_board_entries SET closed_by = 'owner', close_note = NULL
  WHERE kind = 'question' AND state = 'removed'
    AND close_note = 'Your owner archived this question without answering.';
UPDATE session_board_entries
  SET closed_by = CASE WHEN state IN ('answered', 'read') OR answer_text IS NOT NULL THEN 'owner' ELSE 'agent' END,
      closed_at = COALESCE(closed_at, updated_at)
  WHERE state <> 'open' AND closed_by IS NULL;
COMMIT;
`

export function installSessionBoardSchema(db: OrchestrationDb): void {
  db.db.exec(SESSION_BOARD_SCHEMA_SQL)
  if (!db.hasColumn('session_board_entries', 'closed_by')) {
    db.db.exec(ADD_CLOSED_BY_SQL)
  }
}
