import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Database from '../../../../sqlite/sync-database'
import { OrchestrationDb } from '../orchestration-db'
import type { SessionBoardAsker } from './session-board-entry-store'

const PANE = 'tab_a:11111111-1111-4111-8111-111111111111'
const PANE_MOVED_TO_OTHER_TAB = 'tab_b:11111111-1111-4111-8111-111111111111'
const OTHER_PANE = 'tab_a:22222222-2222-4222-8222-222222222222'

const terminalAsker: SessionBoardAsker = {
  worktreeId: 'wt_1',
  paneKey: PANE,
  orcaSessionId: null,
  terminalHandle: 'term_1'
}
const chatAsker: SessionBoardAsker = {
  worktreeId: 'wt_1',
  paneKey: null,
  orcaSessionId: 'chat_root',
  terminalHandle: null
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

  it('creates the table when a version 53 database opens, and keeps its rows through a reset and a reopen', () => {
    const path = databasePath()
    openDb(path)
    open.pop()!.close()
    const old = new Database(path)
    old.exec('DROP TABLE session_board_entries')
    old.pragma('user_version = 53')
    old.close()

    const upgraded = openDb(path)
    expect(upgraded.db.pragma('user_version', { simple: true })).toBe(54)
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
      terminalHandle: 'term_1',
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
    expect(db.listSessionBoardQuestionsForAsker(moved).map((entry) => entry.id)).toEqual([mine.id])
    expect(db.listSessionBoardQuestionsForAsker(chatAsker).map((entry) => entry.id)).toEqual([
      chat.id
    ])
    expect(() => db.removeSessionBoardQuestion(mine.id, chatAsker, undefined)).toThrowError(
      expect.objectContaining({ code: 'question_not_found' })
    )

    const removed = db.removeSessionBoardQuestion(mine.id, moved, 'recorded')
    expect(removed).toMatchObject({ state: 'removed', closeNote: 'recorded' })
    expect(removed.closedAt).not.toBeNull()
    expect(db.listSessionBoardQuestionsForAsker(terminalAsker)).toEqual([])
    expect(
      db
        .listSessionBoardQuestionsForAsker(terminalAsker, { includeRemoved: true })
        .map((entry) => entry.id)
    ).toEqual([mine.id])
    expect(
      db.listSessionBoardQuestionsForSession({ paneKey: PANE }).map((entry) => entry.id)
    ).toEqual([])
    expect(db.listSessionBoardQuestionsForSession({ worktreeId: 'wt_1' })).toHaveLength(2)
  })

  it('keeps the first answer, replays it, and refuses a different one or one for a removed question', () => {
    const db = openDb(':memory:')
    const question = db.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Proceed?',
      body: ''
    })

    expect(db.answerSessionBoardQuestion(question.id, 'yes')).toMatchObject({
      first: true,
      entry: { state: 'answered', answerText: 'yes' }
    })
    expect(db.answerSessionBoardQuestion(question.id, 'yes')).toMatchObject({
      first: false,
      entry: { state: 'answered', answerText: 'yes' }
    })
    expect(() => db.answerSessionBoardQuestion(question.id, 'no')).toThrowError(
      expect.objectContaining({ code: 'answer_conflict' })
    )

    const withdrawn = db.addSessionBoardEntry({
      kind: 'question',
      asker: terminalAsker,
      title: 'Withdrawn?',
      body: ''
    })
    db.removeSessionBoardQuestion(withdrawn.id, terminalAsker, undefined)
    expect(() => db.answerSessionBoardQuestion(withdrawn.id, 'yes')).toThrowError(
      expect.objectContaining({ code: 'answer_conflict' })
    )
    expect(db.getSessionBoardEntry(withdrawn.id)).toMatchObject({
      state: 'removed',
      answerText: null
    })
  })
})
