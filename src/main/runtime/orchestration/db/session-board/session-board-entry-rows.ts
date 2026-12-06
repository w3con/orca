// Reading the session board: its row shape and the one query every list of it goes through.
import { BotItemAskSchema, type BotItemAsk } from '../../../../../shared/bots/bot-item-ask'
import type {
  SessionBoardEntry,
  SessionBoardKind,
  SessionBoardState
} from '../../../../../shared/session-board/session-board-entry'
import type { OrchestrationDb } from '../orchestration-db'
import {
  isEquivalentPaneKey,
  paneKeyMatchSuffix,
  REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL
} from '../pane-key-match'

export type SessionBoardRow = {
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
  feedOnly?: boolean
}

export function parseAsk(json: string | null): BotItemAsk | null {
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

export function toEntry(row: SessionBoardRow): SessionBoardEntry {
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

export type SessionRef = Pick<SessionBoardAsker, 'paneKey' | 'orcaSessionId'>

export function ownedBy(row: SessionBoardRow, session: SessionRef): boolean {
  return (
    (session.paneKey !== null &&
      row.pane_key !== null &&
      isEquivalentPaneKey(row.pane_key, session.paneKey)) ||
    (session.orcaSessionId !== null && row.orca_session_id === session.orcaSessionId)
  )
}

export function selectEntries(
  db: OrchestrationDb,
  query: {
    kind?: SessionBoardKind
    states: readonly SessionBoardState[]
    worktreeId?: string
    // Absent: any session. Present with neither key: no session.
    session?: SessionRef
    // Oldest first by default; newest first by when it was last changed, which is when it closed.
    newestFirst?: boolean
    limit?: number
  }
): SessionBoardRow[] {
  const where = [`state IN (${query.states.map(() => '?').join(', ')})`]
  const args: (string | number)[] = [...query.states]
  if (query.kind !== undefined) {
    where.push('kind = ?')
    args.push(query.kind)
  }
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
  // The pane filter below drops rows after the query, so only a query without one can cut in SQL.
  const cutInSql = query.limit !== undefined && !session
  const rows = db.db
    .prepare(
      `SELECT * FROM session_board_entries WHERE ${where.join(' AND ')}
       ORDER BY ${query.newestFirst ? 'updated_at DESC, rowid DESC' : 'created_at, rowid'}${cutInSql ? ' LIMIT ?' : ''}`
    )
    .all(...args, ...(cutInSql ? [query.limit!] : []))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * of a table this file creates returns SessionBoardRow.
  const found = rows as SessionBoardRow[]
  // The suffix only narrows; a pane key is the same pane when its leaf is.
  const owned = session ? found.filter((row) => ownedBy(row, session)) : found
  return query.limit === undefined ? owned : owned.slice(0, query.limit)
}
