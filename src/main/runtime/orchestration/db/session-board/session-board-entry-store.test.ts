import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Database from '../../../../sqlite/sync-database'
import { OrchestrationDb } from '../orchestration-db'
import { isDismissedQuestion } from '../../../../../shared/session-board/session-board-entry'
import type { SessionBoardAsker } from './session-board-entry-rows'

const PANE = 'tab_a:11111111-1111-4111-8111-111111111111'
const PANE_MOVED_TO_OTHER_TAB = 'tab_b:11111111-1111-4111-8111-111111111111'
const OTHER_PANE = 'tab_a:22222222-2222-4222-8222-222222222222'

const terminalAsker: SessionBoardAsker = {
  worktreeId: 'wt_1',
  paneKey: PANE,
  orcaSessionId: null
}
const chatAsker: SessionBoardAsker = {
  worktreeId: 'wt_1',
  paneKey: null,
  orcaSessionId: 'chat_root'
}

describe('session board entry store', () => {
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
    const directory = mkdtempSync(join(tmpdir(), 'orca-session-board-'))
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
    old.exec('DROP TABLE session_board_entries')
    old.close()

    const upgraded = openDb(path)
    expect(upgraded.db.pragma('user_version', { simple: true })).toBe(current)
    const question = upgraded.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Merge now?',
      body: 'The reviewer is out.',
      replies: { options: [{ label: 'Yes' }, { label: 'No' }] }
    })

    upgraded.resetAll()
    upgraded.resetTasks()
    upgraded.resetMessages()
    open.pop()!.close()

    expect(openDb(path).getSessionBoardEntry(question.id)).toEqual({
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
      closedBy: null
    })
  })

  it('gives rows from before closed_by who closed them and when, once, as the column arrives', () => {
    const path = databasePath()
    openDb(path)
    open.pop()!.close()
    const old = new Database(path)
    old.exec(`DROP TABLE session_board_entries;
      CREATE TABLE session_board_entries (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, worktree_id TEXT, pane_key TEXT, orca_session_id TEXT,
        title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', ask_json TEXT,
        state TEXT NOT NULL DEFAULT 'open', answer_text TEXT, close_note TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, closed_at INTEGER)`)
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
    expect(upgraded.getSessionBoardEntry('q_dismissed')).toMatchObject({
      closedBy: 'owner',
      closeNote: null,
      closedAt: 300
    })
    expect(isDismissedQuestion(upgraded.getSessionBoardEntry('q_dismissed')!)).toBe(true)
    expect(upgraded.getSessionBoardEntry('q_answered')).toMatchObject({
      closedBy: 'owner',
      closedAt: 200,
      ask: { questions: [{ prompt: 'Merge now?', options: [{ label: 'Yes' }], recommended: 0 }] }
    })
    expect(upgraded.getSessionBoardEntry('q_withdrawn')).toMatchObject({
      closedBy: 'agent',
      closeNote: 'recorded'
    })
    expect(upgraded.getSessionBoardEntry('n_open')).toMatchObject({
      closedBy: null,
      closedAt: null
    })
    // The answer's backfilled close is what retention reads.
    expect(upgraded.deleteSessionBoardArchivedBefore(250)).toBe(1)
    expect(upgraded.getSessionBoardEntry('q_answered')).toBeUndefined()
  })

  it('lists an asker only its own questions, and keeps removed ones as history', () => {
    const db = openDb(':memory:')
    const mine = db.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'mine',
      body: ''
    })
    const chat = db.addSessionBoardEntry({
      kind: 'question',
      asker: chatAsker,
      title: 'a chat question',
      body: ''
    })
    db.addSessionBoardEntry({
      kind: 'question',
      asker: { ...terminalAsker, paneKey: OTHER_PANE },
      title: 'another pane',
      body: ''
    })

    // The same pane after it moved to another tab is still the asker.
    const moved = { ...terminalAsker, paneKey: PANE_MOVED_TO_OTHER_TAB }
    expect(db.listSessionBoardEntriesForAsker('question', moved).map((entry) => entry.id)).toEqual([
      mine.id
    ])
    expect(
      db.listSessionBoardEntriesForAsker('question', chatAsker).map((entry) => entry.id)
    ).toEqual([chat.id])
    expect(
      db
        .listSessionBoardForOwner({ paneKey: PANE_MOVED_TO_OTHER_TAB }, 50)
        .feed.map((entry) => entry.id)
    ).toEqual([mine.id])
    expect(() =>
      db.removeSessionBoardEntry('question', mine.id, chatAsker, undefined)
    ).toThrowError(expect.objectContaining({ code: 'question_not_found' }))

    const removed = db.removeSessionBoardEntry('question', mine.id, moved, 'recorded')
    expect(removed).toMatchObject({ state: 'removed', closeNote: 'recorded', closedBy: 'agent' })
    expect(removed.closedAt).not.toBeNull()
    expect(db.listSessionBoardEntriesForAsker('question', terminalAsker)).toEqual([])
    expect(
      db
        .listSessionBoardEntriesForAsker('question', terminalAsker, { all: true })
        .map((entry) => entry.id)
    ).toEqual([mine.id])
    expect(
      db.listSessionBoardForOwner({ paneKey: PANE }, 50).feed.map((entry) => entry.id)
    ).toEqual([])
    expect(db.listSessionBoardForOwner({ worktreeId: 'wt_1' }, 50).feed).toHaveLength(2)
  })

  it('refuses an answer for a removed question and leaves it unanswered', () => {
    const db = openDb(':memory:')
    const withdrawn = db.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Withdrawn?',
      body: ''
    })
    db.removeSessionBoardEntry('question', withdrawn.id, terminalAsker, undefined)

    expect(() => db.answerSessionBoardQuestion(withdrawn.id, 'yes')).toThrowError(
      expect.objectContaining({ code: 'answer_conflict' })
    )
    expect(db.getSessionBoardEntry(withdrawn.id)).toMatchObject({
      state: 'removed',
      answerText: null
    })
  })

  it('moves only an open note to read, once, and shows it to the owner in the archive instead of the feed', () => {
    const db = openDb(':memory:')
    const note = db.addSessionBoardEntry({
      kind: 'note',
      asker: terminalAsker,
      title: 'Branch is green',
      body: ''
    })
    const question = db.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Merge?',
      body: ''
    })
    const withdrawn = db.addSessionBoardEntry({
      kind: 'note',
      asker: terminalAsker,
      title: 'Never mind',
      body: ''
    })
    db.removeSessionBoardEntry('note', withdrawn.id, terminalAsker, undefined)
    expect(db.countSessionBoardOpenEntries('wt_1')).toEqual({ openQuestions: 1, unreadNotes: 1 })

    const first = db.markSessionBoardNoteRead(note.id)
    const again = db.markSessionBoardNoteRead(note.id)

    expect(first).toMatchObject({ changed: true, entry: { state: 'read' } })
    expect(first.entry.closedAt).not.toBeNull()
    expect(again).toEqual({ changed: false, entry: first.entry })
    expect(() => db.markSessionBoardNoteRead(question.id)).toThrowError(
      expect.objectContaining({ code: 'note_not_found' })
    )
    expect(() => db.markSessionBoardNoteRead(withdrawn.id)).toThrowError(
      expect.objectContaining({ code: 'note_removed' })
    )
    expect(db.getSessionBoardEntry(question.id)).toMatchObject({ state: 'open' })
    expect(db.getSessionBoardEntry(withdrawn.id)).toMatchObject({ state: 'removed' })

    const board = db.listSessionBoardForOwner({ paneKey: PANE }, 50)
    expect(board.feed.map((entry) => entry.id)).toEqual([question.id])
    expect(board.archive.map((entry) => entry.id).toSorted()).toEqual(
      [note.id, withdrawn.id].toSorted()
    )
    expect(db.countSessionBoardOpenEntries('wt_1')).toEqual({ openQuestions: 1, unreadNotes: 0 })
  })

  it('cuts the archive to its limit, newest first, and says it left older entries out', () => {
    const db = openDb(':memory:')
    const ids = ['a', 'b', 'c'].map((title) => {
      const note = db.addSessionBoardEntry({ kind: 'note', asker: terminalAsker, title, body: '' })
      db.markSessionBoardNoteRead(note.id)
      return note.id
    })

    const board = db.listSessionBoardForOwner({ worktreeId: 'wt_1' }, 2)

    expect(board.archive.map((entry) => entry.id)).toEqual([ids[2], ids[1]])
    expect(board).toMatchObject({ archiveLimit: 2, archiveTruncated: true })
  })

  it('deletes by id only archived entries, never one still waiting', () => {
    const db = openDb(':memory:')
    const add = (title: string) =>
      db.addSessionBoardEntry({ kind: 'note', asker: terminalAsker, title, body: '' }).id
    const waiting = add('Still waiting')
    const read = add('Read')
    db.markSessionBoardNoteRead(read)

    expect(db.deleteSessionBoardArchivedEntries([waiting, read])).toBe(1)
    expect(db.getSessionBoardEntry(waiting)).toMatchObject({ state: 'open' })
    expect(db.getSessionBoardEntry(read)).toBeUndefined()
  })

  it('keeps a question changing only while it waits, and its answer as when it closed', () => {
    const db = openDb(':memory:')
    const question = db.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Merge now?',
      body: '',
      replies: { options: [{ label: 'Yes' }, { label: 'No' }], recommended: 1 }
    })
    // The replies answer the title, whatever it becomes.
    expect(
      db.updateSessionBoardEntry('question', question.id, terminalAsker, { title: 'Merge today?' })
    ).toMatchObject({
      ask: { questions: [{ prompt: 'Merge today?', options: [{ label: 'Yes' }, { label: 'No' }] }] }
    })

    expect(db.answerSessionBoardQuestion(question.id, 'Wait').entry).toMatchObject({
      closedBy: 'owner',
      closedAt: expect.any(Number)
    })
    expect(() =>
      db.updateSessionBoardEntry('question', question.id, terminalAsker, { title: 'Too late' })
    ).toThrowError(expect.objectContaining({ code: 'question_not_open' }))
    expect(db.getSessionBoardEntry(question.id)).toMatchObject({ title: 'Merge today?' })

    // The agent removing the answered question later keeps when, and by whom, it closed.
    db.db.prepare('UPDATE session_board_entries SET closed_at = 1000 WHERE id = ?').run(question.id)
    const removed = db.removeSessionBoardEntry('question', question.id, terminalAsker, 'recorded')
    expect(removed).toMatchObject({ state: 'removed', closedAt: 1000, closedBy: 'owner' })
    expect(isDismissedQuestion(removed)).toBe(false)
    expect(db.deleteSessionBoardArchivedBefore(2000)).toBe(1)
  })
})
