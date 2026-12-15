// Reading the owner inbox: its row shape and the one query every list of it goes through.
import type { BotItemAsk } from '../../../../../shared/bots/bot-item-ask'
import {
  QuestionRepliesSchema,
  type QuestionReplies
} from '../../../../../shared/rpc-contract/owner-inbox-params'
import type {
  NoteState,
  QuestionState,
  OwnerInboxCloser,
  OwnerInboxEntry,
  OwnerInboxKind,
  OwnerInboxState
} from '../../../../../shared/owner-inbox/owner-inbox-entry'
import type { OrchestrationDb } from '../orchestration-db'
import {
  isEquivalentPaneKey,
  paneKeyMatchSuffix,
  REMOTE_ATTACHMENT_PANE_KEY_MATCH_SUFFIX_SQL
} from '../pane-key-match'

export type OwnerInboxRow = {
  id: string
  kind: OwnerInboxKind
  worktree_id: string | null
  pane_key: string | null
  orca_session_id: string | null
  title: string
  body: string
  /** A question's quick replies: `{options, recommended}`; rows written before that hold a whole ask. */
  ask_json: string | null
  state: OwnerInboxState
  answer_text: string | null
  close_note: string | null
  created_at: number
  updated_at: number
  closed_at: number | null
  closed_by: OwnerInboxCloser | null
  revision: number
  /** The asker's terminal process when it asked; an answer goes only to that process. */
  asker_incarnation: string | null
  /** The hash of the launch token that proved that agent; null when its identity had none. */
  asker_launch_hash: string | null
  /** The agent and model the asker named when it asked, as raw ids; for display only. */
  asker_agent: string | null
  asker_model: string | null
  /** 1 for a row the in-place upgrade found, asked before identities were recorded; 0 for any other. */
  asker_legacy: number
}

/** Who wrote an entry: the pane it runs in, or the chat session it is. */
export type OwnerInboxAsker = {
  worktreeId: string | null
  paneKey: string | null
  orcaSessionId: string | null
  /** The terminal process behind the pane at that time; null for a chat with no terminal. */
  processIncarnation: string | null
  /** The launch token's hash that proved this terminal agent; absent for a chat or a hand-typed agent. */
  launchTokenHash?: string | null
  /** The agent and model it ran as, when known; shown on the card, never matched. */
  agent?: string | null
  model?: string | null
}

export type OwnerInboxFilter = {
  paneKey?: string
  orcaSessionId?: string
  worktreeId?: string
}

/** A question's stored quick replies, or null; an older row's whole ask gives its first decision's. */
function parseReplies(json: string | null): QuestionReplies | null {
  if (!json) {
    return null
  }
  try {
    const stored: unknown = JSON.parse(json)
    const legacy =
      stored &&
      typeof stored === 'object' &&
      'questions' in stored &&
      Array.isArray(stored.questions)
        ? stored.questions[0]
        : stored
    const parsed = QuestionRepliesSchema.safeParse(legacy)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** The quick replies as the one decision they answer, which is the title. */
function askOf(title: string, replies: QuestionReplies | null): BotItemAsk | null {
  return replies ? { questions: [{ prompt: title, ...replies }] } : null
}

export function toEntry(row: OwnerInboxRow): OwnerInboxEntry {
  const shared = {
    id: row.id,
    worktreeId: row.worktree_id,
    paneKey: row.pane_key,
    orcaSessionId: row.orca_session_id,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at,
    closedBy: row.closed_by,
    revision: row.revision,
    agent: row.asker_agent ?? null,
    model: row.asker_model ?? null
  }
  // oxlint-disable typescript/consistent-type-assertions -- SAFETY: the table's CHECK and every write keep each kind to its own states.
  return row.kind === 'question'
    ? {
        ...shared,
        kind: 'question',
        state: row.state as QuestionState,
        ask: askOf(row.title, parseReplies(row.ask_json)),
        answerText: row.answer_text,
        closeNote: row.close_note
      }
    : { ...shared, kind: 'note', state: row.state as NoteState }
  // oxlint-enable typescript/consistent-type-assertions
}

export type SessionRef = Pick<OwnerInboxAsker, 'paneKey' | 'orcaSessionId'>

export function ownedBy(row: OwnerInboxRow, session: SessionRef): boolean {
  return (
    (session.paneKey !== null &&
      row.pane_key !== null &&
      isEquivalentPaneKey(row.pane_key, session.paneKey)) ||
    (session.orcaSessionId !== null && row.orca_session_id === session.orcaSessionId)
  )
}

/** The archive's order, also the key that merges pages from several hosts. */
const ARCHIVE_ORDER_SQL = 'closed_at DESC, id'

export function selectEntries(
  db: OrchestrationDb,
  query: {
    kind?: OwnerInboxKind
    states: readonly OwnerInboxState[]
    worktreeId?: string
    // Absent: any session. Present with neither key: no session.
    session?: SessionRef
    // Oldest first by default; newest first by when it closed, then by id: the order the archive pages in.
    newestFirst?: boolean
    limit?: number
  }
): OwnerInboxRow[] {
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
      `SELECT * FROM owner_inbox_entries WHERE ${where.join(' AND ')}
       ORDER BY ${query.newestFirst ? ARCHIVE_ORDER_SQL : 'created_at, rowid'}${cutInSql ? ' LIMIT ?' : ''}`
    )
    .all(...args, ...(cutInSql ? [query.limit!] : []))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: SELECT * of a table this file creates returns OwnerInboxRow.
  const found = rows as OwnerInboxRow[]
  // The suffix only narrows; a pane key is the same pane when its leaf is.
  const owned = session ? found.filter((row) => ownedBy(row, session)) : found
  return query.limit === undefined ? owned : owned.slice(0, query.limit)
}
