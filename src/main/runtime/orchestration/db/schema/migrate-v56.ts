import type { OrchestrationDb } from '../orchestration-db'
import { SESSION_BOARD_SCHEMA_SQL } from '../session-board/session-board-entry-store'

/** The owner's session board: questions agents ask, kept apart from orchestration work. Only creates, so older builds ignore it. */
export function migrateV56(this: OrchestrationDb, current: number): void {
  if (current >= 56) {
    return
  }
  this.db.exec(SESSION_BOARD_SCHEMA_SQL)
}
