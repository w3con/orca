import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Database from '../../../../sqlite/sync-database'
import { OrchestrationDb } from '../orchestration-db'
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
      ask: { questions: [{ prompt: 'Merge now?', options: [{ label: 'Yes' }, { label: 'No' }] }] }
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
      closedAt: null
    })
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
    // Another session's remove reads as already gone and leaves the entry open.
    expect(db.removeSessionBoardEntry('question', mine.id, chatAsker, undefined)).toBeNull()
    expect(db.getSessionBoardEntry(mine.id)).toMatchObject({ state: 'open' })

    const removed = db.removeSessionBoardEntry('question', mine.id, moved, 'recorded')
    expect(removed).toMatchObject({ state: 'removed', closeNote: 'recorded' })
    expect(removed?.closedAt).not.toBeNull()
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

  it('deletes only archived entries: by id, and by age only those closed before the cutoff', () => {
    const db = openDb(':memory:')
    const DAY = 86_400_000
    const now = Date.UTC(2026, 5, 1)
    const add = (title: string, closedDaysAgo: number | null) => {
      const note = db.addSessionBoardEntry({ kind: 'note', asker: terminalAsker, title, body: '' })
      if (closedDaysAgo !== null) {
        db.markSessionBoardNoteRead(note.id)
      }
      const at = now - (closedDaysAgo ?? 400) * DAY
      db.db
        .prepare(
          'UPDATE session_board_entries SET created_at = ?, updated_at = ?, closed_at = ? WHERE id = ?'
        )
        .run(at, at, closedDaysAgo === null ? null : at, note.id)
      return note.id
    }
    const waiting = add('Still waiting', null)
    const old = add('Read long ago', 120)
    const recent = add('Read last week', 7)
    const undated = add('Closed before closed_at', 120)
    db.db.prepare('UPDATE session_board_entries SET closed_at = NULL WHERE id = ?').run(undated)

    expect(db.deleteSessionBoardArchivedBefore(now - 90 * DAY)).toBe(2)
    expect([waiting, old, recent, undated].map((id) => db.getSessionBoardEntry(id)?.id)).toEqual([
      waiting,
      undefined,
      recent,
      undefined
    ])

    expect(db.deleteSessionBoardArchivedEntries([waiting, recent])).toBe(1)
    expect(db.getSessionBoardEntry(waiting)).toMatchObject({ state: 'open' })
    expect(db.getSessionBoardEntry(recent)).toBeUndefined()
  })

  it('changes a question only while it is waiting, and replaces its whole ask', () => {
    const db = openDb(':memory:')
    const question = db.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Merge now?',
      body: '',
      ask: { questions: [{ prompt: 'Merge now?', options: [{ label: 'Yes' }, { label: 'No' }] }] }
    })

    const retitled = db.updateSessionBoardEntry('question', question.id, terminalAsker, {
      title: 'Merge today?'
    })
    expect(retitled.ask?.questions[0]?.prompt).toBe('Merge today?')

    const reasked = db.updateSessionBoardEntry('question', question.id, terminalAsker, {
      ask: { questions: [{ prompt: 'placeholder', options: [{ label: 'Wait' }] }] }
    })
    expect(reasked.ask).toEqual({
      questions: [{ prompt: 'Merge today?', options: [{ label: 'Wait' }] }]
    })

    db.answerSessionBoardQuestion(question.id, 'Wait')
    expect(() =>
      db.updateSessionBoardEntry('question', question.id, terminalAsker, { title: 'Too late' })
    ).toThrowError(expect.objectContaining({ code: 'question_not_open' }))
    expect(db.getSessionBoardEntry(question.id)).toMatchObject({ title: 'Merge today?' })
  })
})
