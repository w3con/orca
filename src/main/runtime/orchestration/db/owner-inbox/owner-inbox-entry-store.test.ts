import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Database from '../../../../sqlite/sync-database'
import { OrchestrationDb } from '../orchestration-db'
import { isDismissedQuestion } from '../../../../../shared/owner-inbox/owner-inbox-entry'
import type { OwnerInboxAsker } from './owner-inbox-entry-rows'

const PANE = 'tab_a:11111111-1111-4111-8111-111111111111'
const PANE_MOVED_TO_OTHER_TAB = 'tab_b:11111111-1111-4111-8111-111111111111'
const OTHER_PANE = 'tab_a:22222222-2222-4222-8222-222222222222'

const terminalAsker: OwnerInboxAsker = {
  worktreeId: 'wt_1',
  paneKey: PANE,
  orcaSessionId: null,
  processIncarnation: 'pty_a:inc_1'
}
const chatAsker: OwnerInboxAsker = {
  worktreeId: 'wt_1',
  paneKey: null,
  orcaSessionId: 'chat_root',
  processIncarnation: null
}

describe('owner inbox entry store', () => {
  const directories: string[] = []
  const open: OrchestrationDb[] = []
  afterEach(() => {
    for (const db of open.splice(0)) {
      db.close()
    }
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true, force: true })
    }
  })
  function databasePath(): string {
    const directory = mkdtempSync(join(tmpdir(), 'orca-owner-inbox-'))
    directories.push(directory)
    return join(directory, 'orchestration.db')
  }
  function openDb(path: string): OrchestrationDb {
    const db = new OrchestrationDb(path)
    open.push(db)
    return db
  }

  it('creates the table when an existing database opens, and keeps its rows through a reset and a reopen', () => {
    const path = databasePath()
    const current = openDb(path).db.pragma('user_version', { simple: true })
    open.pop()!.close()
    const old = new Database(path)
    old.exec('DROP TABLE owner_inbox_entries')
    old.close()

    const upgraded = openDb(path)
    expect(upgraded.db.pragma('user_version', { simple: true })).toBe(current)
    const question = upgraded.addOwnerInboxEntry({
      kind: 'question',
      asker: { ...terminalAsker, agent: 'claude', model: 'claude-opus-5-5' },
      title: 'Merge now?',
      body: 'The reviewer is out.',
      replies: { options: [{ label: 'Yes' }, { label: 'No' }] }
    })

    upgraded.resetAll()
    upgraded.resetTasks()
    upgraded.resetMessages()
    open.pop()!.close()

    expect(openDb(path).getOwnerInboxEntry(question.id)).toEqual({
      id: question.id,
      kind: 'question',
      worktreeId: 'wt_1',
      paneKey: PANE,
      orcaSessionId: null,
      title: 'Merge now?',
      body: 'The reviewer is out.',
      ask: { questions: [{ prompt: 'Merge now?', options: [{ label: 'Yes' }, { label: 'No' }] }] },
      state: 'open',
      answerText: null,
      closeNote: null,
      createdAt: question.createdAt,
      updatedAt: question.createdAt,
      closedAt: null,
      closedBy: null,
      revision: 1,
      agent: 'claude',
      model: 'claude-opus-5-5'
    })
  })

  it('renames a table from before closed_by and gives its rows who closed them and when, once', () => {
    const path = databasePath()
    openDb(path)
    open.pop()!.close()
    const old = new Database(path)
    old.exec(`DROP TABLE owner_inbox_entries;
      CREATE TABLE session_board_entries (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, worktree_id TEXT, pane_key TEXT, orca_session_id TEXT,
        title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', ask_json TEXT,
        state TEXT NOT NULL DEFAULT 'open', answer_text TEXT, close_note TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, closed_at INTEGER);
      CREATE INDEX idx_session_board_entries_session ON session_board_entries(orca_session_id)`)
    const insert = old.prepare(
      `INSERT INTO session_board_entries
         (id, kind, pane_key, title, ask_json, state, answer_text, close_note, created_at, updated_at, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?)`
    )
    const legacyAsk = JSON.stringify({
      questions: [{ prompt: 'Merge now?', options: [{ label: 'Yes' }], recommended: 0 }]
    })
    insert.run(
      'q_dismissed',
      'question',
      PANE,
      'Ship?',
      null,
      'removed',
      null,
      'Your owner archived this question without answering.',
      300,
      300
    )
    insert.run(
      'q_answered',
      'question',
      PANE,
      'Merge now?',
      legacyAsk,
      'answered',
      'Wait',
      null,
      200,
      null
    )
    insert.run(
      'q_withdrawn',
      'question',
      PANE,
      'Reset?',
      null,
      'removed',
      null,
      'recorded',
      400,
      400
    )
    insert.run('n_open', 'note', PANE, 'Green', null, 'open', null, null, 100, null)
    old.close()

    const upgraded = openDb(path)
    const named = (pattern: string): unknown[] =>
      upgraded.db
        .prepare('SELECT name FROM sqlite_master WHERE name LIKE ? ORDER BY name')
        .all(pattern)
    expect(named('%session_board%')).toEqual([])
    expect(named('%owner_inbox%')).toEqual([
      { name: 'idx_owner_inbox_entries_archive' },
      { name: 'idx_owner_inbox_entries_pane_suffix' },
      { name: 'idx_owner_inbox_entries_session' },
      { name: 'idx_owner_inbox_entries_worktree_state' },
      { name: 'owner_inbox_entries' },
      { name: 'sqlite_autoindex_owner_inbox_entries_1' }
    ])
    expect(upgraded.getOwnerInboxEntry('q_answered')).toMatchObject({
      revision: 1,
      agent: null,
      model: null
    })
    expect(upgraded.getOwnerInboxAskerIdentity('q_answered')).toEqual({
      processIncarnation: null,
      launchTokenHash: null,
      legacy: true
    })
    expect(upgraded.getOwnerInboxEntry('q_dismissed')).toMatchObject({
      closedBy: 'owner',
      closeNote: null,
      closedAt: 300
    })
    expect(isDismissedQuestion(upgraded.getOwnerInboxEntry('q_dismissed')!)).toBe(true)
    expect(upgraded.getOwnerInboxEntry('q_answered')).toMatchObject({
      closedBy: 'owner',
      closedAt: 200,
      ask: { questions: [{ prompt: 'Merge now?', options: [{ label: 'Yes' }], recommended: 0 }] }
    })
    expect(upgraded.getOwnerInboxEntry('q_withdrawn')).toMatchObject({
      closedBy: 'agent',
      closeNote: 'recorded'
    })
    expect(upgraded.getOwnerInboxEntry('n_open')).toMatchObject({
      closedBy: null,
      closedAt: null
    })
    open.pop()!.close()
    // Opening again finds nothing left to upgrade.
    const reopened = openDb(path)
    expect(reopened.getOwnerInboxEntry('q_withdrawn')).toMatchObject({ closedBy: 'agent' })
    // The answer's backfilled close is what retention reads.
    expect(reopened.deleteOwnerInboxArchivedBefore(250)).toBe(1)
    expect(reopened.getOwnerInboxEntry('q_answered')).toBeUndefined()
  })

  it.each([
    ['before revisions', ''],
    [
      'from an earlier build with revisions and asker processes',
      ', revision INTEGER NOT NULL DEFAULT 1, asker_incarnation TEXT'
    ]
  ])('gives a current table %s its missing columns, keeping every row, once', (_, extra) => {
    const path = databasePath()
    openDb(path)
    open.pop()!.close()
    const old = new Database(path)
    old.exec(`DROP TABLE owner_inbox_entries;
      CREATE TABLE owner_inbox_entries (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, worktree_id TEXT, pane_key TEXT, orca_session_id TEXT,
        title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', ask_json TEXT,
        state TEXT NOT NULL DEFAULT 'open', answer_text TEXT, close_note TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, closed_at INTEGER, closed_by TEXT${extra})`)
    old
      .prepare(
        `INSERT INTO owner_inbox_entries (id, kind, pane_key, title, state, created_at, updated_at, closed_at, closed_by)
         VALUES ('q_open', 'question', ?, 'Merge now?', 'open', 100, 100, NULL, NULL),
                ('q_done', 'question', ?, 'Ship?', 'answered', 100, 200, 200, 'owner')`
      )
      .run(PANE, PANE)
    old.close()
    const snapshot = (db: OrchestrationDb) =>
      db.db.prepare('SELECT id, state, closed_at FROM owner_inbox_entries ORDER BY id').all()

    const upgraded = openDb(path)
    const rows = [
      { id: 'q_done', state: 'answered', closed_at: 200 },
      { id: 'q_open', state: 'open', closed_at: null }
    ]
    expect(snapshot(upgraded)).toEqual(rows)
    expect(upgraded.getOwnerInboxEntry('q_open')).toMatchObject({
      revision: 1,
      agent: null,
      model: null
    })
    // The rows the upgrade found are marked; one written afterwards, with no identity, is not.
    const written = upgraded.addOwnerInboxEntry({
      kind: 'question',
      asker: { ...terminalAsker, processIncarnation: null },
      title: 'After',
      body: ''
    })
    expect(upgraded.getOwnerInboxAskerIdentity('q_open')).toEqual({
      processIncarnation: null,
      launchTokenHash: null,
      legacy: true
    })
    expect(upgraded.getOwnerInboxAskerIdentity(written.id).legacy).toBe(false)
    open.pop()!.close()
    expect(snapshot(openDb(path))).toEqual([...rows, expect.objectContaining({ state: 'open' })])
    expect(openDb(path).getOwnerInboxAskerIdentity(written.id).legacy).toBe(false)
  })

  it('leaves the table as it was when a step of its upgrade fails', () => {
    const path = databasePath()
    openDb(path)
    open.pop()!.close()
    const old = new Database(path)
    // No closed_at: the closed_by backfill fails after its column was added.
    old.exec(`DROP TABLE owner_inbox_entries;
      CREATE TABLE owner_inbox_entries (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, worktree_id TEXT, pane_key TEXT, orca_session_id TEXT,
        title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', ask_json TEXT,
        state TEXT NOT NULL DEFAULT 'open', answer_text TEXT, close_note TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      INSERT INTO owner_inbox_entries (id, kind, title, state, created_at, updated_at)
        VALUES ('q_done', 'question', 'Ship?', 'answered', 100, 200)`)
    old.close()

    expect(() => new OrchestrationDb(path)).toThrow()

    const after = new Database(path)
    const columns = after.prepare('PRAGMA table_info(owner_inbox_entries)').all()
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: PRAGMA table_info rows always carry a name
    expect(columns.map((column) => (column as { name: string }).name)).not.toContain('closed_by')
    // Nothing is left open: a write goes through.
    after.exec("UPDATE owner_inbox_entries SET title = 'Ship it?'")
    after.close()
  })

  it('lists an asker only its own questions, and keeps removed ones as history', () => {
    const db = openDb(':memory:')
    const mine = db.addOwnerInboxEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'mine',
      body: ''
    })
    const chat = db.addOwnerInboxEntry({
      kind: 'question',
      asker: chatAsker,
      title: 'a chat question',
      body: ''
    })
    db.addOwnerInboxEntry({
      kind: 'question',
      asker: { ...terminalAsker, paneKey: OTHER_PANE },
      title: 'another pane',
      body: ''
    })

    // The same pane after it moved to another tab is still the asker.
    const moved = { ...terminalAsker, paneKey: PANE_MOVED_TO_OTHER_TAB }
    expect(db.listOwnerInboxEntriesForAsker('question', moved).map((entry) => entry.id)).toEqual([
      mine.id
    ])
    expect(
      db.listOwnerInboxEntriesForAsker('question', chatAsker).map((entry) => entry.id)
    ).toEqual([chat.id])
    expect(
      db.listOwnerInbox({ paneKey: PANE_MOVED_TO_OTHER_TAB }, 50).feed.map((entry) => entry.id)
    ).toEqual([mine.id])
    expect(() => db.removeOwnerInboxEntry('question', mine.id, chatAsker, undefined)).toThrowError(
      expect.objectContaining({ code: 'question_not_found' })
    )

    const removed = db.removeOwnerInboxEntry('question', mine.id, moved, 'recorded')
    expect(removed).toMatchObject({ state: 'removed', closeNote: 'recorded', closedBy: 'agent' })
    expect(removed.closedAt).not.toBeNull()
    expect(db.listOwnerInboxEntriesForAsker('question', terminalAsker)).toEqual([])
    expect(
      db
        .listOwnerInboxEntriesForAsker('question', terminalAsker, { all: true })
        .map((entry) => entry.id)
    ).toEqual([mine.id])
    expect(db.listOwnerInbox({ paneKey: PANE }, 50).feed.map((entry) => entry.id)).toEqual([])
    expect(db.listOwnerInbox({ worktreeId: 'wt_1' }, 50).feed).toHaveLength(2)
  })

  it('refuses an answer for a removed question and leaves it unanswered', () => {
    const db = openDb(':memory:')
    const withdrawn = db.addOwnerInboxEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Withdrawn?',
      body: ''
    })
    db.removeOwnerInboxEntry('question', withdrawn.id, terminalAsker, undefined)

    expect(() => db.answerOwnerInboxQuestion(withdrawn.id, 'yes', 1)).toThrowError(
      expect.objectContaining({ code: 'answer_conflict' })
    )
    expect(db.getOwnerInboxEntry(withdrawn.id)).toMatchObject({
      state: 'removed',
      answerText: null
    })
  })

  it('moves only an open note to read, once, and shows it to the owner in the archive instead of the feed', () => {
    const db = openDb(':memory:')
    const note = db.addOwnerInboxEntry({
      kind: 'note',
      asker: terminalAsker,
      title: 'Branch is green',
      body: ''
    })
    const question = db.addOwnerInboxEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Merge?',
      body: ''
    })
    const withdrawn = db.addOwnerInboxEntry({
      kind: 'note',
      asker: terminalAsker,
      title: 'Never mind',
      body: ''
    })
    db.removeOwnerInboxEntry('note', withdrawn.id, terminalAsker, undefined)

    const first = db.markOwnerInboxNoteRead(note.id)
    const again = db.markOwnerInboxNoteRead(note.id)

    expect(first).toMatchObject({ changed: true, entry: { state: 'read' } })
    expect(first.entry.closedAt).not.toBeNull()
    expect(again).toEqual({ changed: false, entry: first.entry })
    expect(() => db.markOwnerInboxNoteRead(question.id)).toThrowError(
      expect.objectContaining({ code: 'note_not_found' })
    )
    expect(() => db.markOwnerInboxNoteRead(withdrawn.id)).toThrowError(
      expect.objectContaining({ code: 'note_removed' })
    )
    expect(db.getOwnerInboxEntry(question.id)).toMatchObject({ state: 'open' })
    expect(db.getOwnerInboxEntry(withdrawn.id)).toMatchObject({ state: 'removed' })

    const inbox = db.listOwnerInbox({ paneKey: PANE }, 50)
    expect(inbox.feed.map((entry) => entry.id)).toEqual([question.id])
    expect(inbox.archive.map((entry) => entry.id).toSorted()).toEqual(
      [note.id, withdrawn.id].toSorted()
    )
  })

  it('orders the archive by when entries closed, then id, and cuts it there', () => {
    const db = openDb(':memory:')
    const close = (title: string, closedAt: number): string => {
      const note = db.addOwnerInboxEntry({ kind: 'note', asker: terminalAsker, title, body: '' })
      db.markOwnerInboxNoteRead(note.id)
      db.db
        .prepare('UPDATE owner_inbox_entries SET closed_at = ?, id = ? WHERE id = ?')
        .run(closedAt, `n_${title}`, note.id)
      return `n_${title}`
    }
    const [old, tieB, tieA, newest] = [
      close('old', 1000),
      close('b', 2000),
      close('a', 2000),
      close('newest', 3000)
    ]
    // Its agent taking the old one back later changes updated_at, not when it closed.
    db.db
      .prepare('UPDATE owner_inbox_entries SET updated_at = ? WHERE id = ?')
      .run(4_000_000_000_000, old)

    const inbox = db.listOwnerInbox({ worktreeId: 'wt_1' }, 3)

    expect(inbox.archive.map((entry) => entry.id)).toEqual([newest, tieA, tieB])
    expect(inbox).toMatchObject({ archiveLimit: 3, archiveTruncated: true })
  })

  it('deletes by id only archived entries, never one still waiting', () => {
    const db = openDb(':memory:')
    const add = (title: string) =>
      db.addOwnerInboxEntry({ kind: 'note', asker: terminalAsker, title, body: '' }).id
    const waiting = add('Still waiting')
    const read = add('Read')
    db.markOwnerInboxNoteRead(read)

    expect(db.deleteOwnerInboxArchivedEntries([waiting, read])).toBe(1)
    expect(db.getOwnerInboxEntry(waiting)).toMatchObject({ state: 'open' })
    expect(db.getOwnerInboxEntry(read)).toBeUndefined()
  })

  it('keeps a question changing only while it waits, and its answer as when it closed', () => {
    const db = openDb(':memory:')
    const question = db.addOwnerInboxEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Merge now?',
      body: '',
      replies: { options: [{ label: 'Yes' }, { label: 'No' }], recommended: 1 }
    })
    // The replies answer the title, whatever it becomes.
    expect(
      db.updateOwnerInboxEntry('question', question.id, terminalAsker, { title: 'Merge today?' })
    ).toMatchObject({
      ask: { questions: [{ prompt: 'Merge today?', options: [{ label: 'Yes' }, { label: 'No' }] }] }
    })

    expect(db.answerOwnerInboxQuestion(question.id, 'Wait', 2).entry).toMatchObject({
      closedBy: 'owner',
      closedAt: expect.any(Number)
    })
    expect(() =>
      db.updateOwnerInboxEntry('question', question.id, terminalAsker, { title: 'Too late' })
    ).toThrowError(expect.objectContaining({ code: 'question_not_open' }))
    expect(db.getOwnerInboxEntry(question.id)).toMatchObject({ title: 'Merge today?' })

    // The agent removing the answered question later keeps when, and by whom, it closed.
    db.db.prepare('UPDATE owner_inbox_entries SET closed_at = 1000 WHERE id = ?').run(question.id)
    const removed = db.removeOwnerInboxEntry('question', question.id, terminalAsker, 'recorded')
    expect(removed).toMatchObject({ state: 'removed', closedAt: 1000, closedBy: 'owner' })
    expect(isDismissedQuestion(removed)).toBe(false)
    expect(db.deleteOwnerInboxArchivedBefore(2000)).toBe(1)
  })
})
