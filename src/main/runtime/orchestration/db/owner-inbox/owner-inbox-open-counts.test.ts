import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../orchestration-db'
import { countOpenOwnerInboxEntries } from './owner-inbox-open-counts'

describe('the owner inbox badge count', () => {
  const directories: string[] = []
  const open: OrchestrationDb[] = []
  afterEach(() => {
    open.splice(0).forEach((db) => db.close())
    directories
      .splice(0)
      .forEach((directory) => rmSync(directory, { recursive: true, force: true }))
  })

  it('counts what waits by workspace and session, a session once whatever its pane, and leaves out what is closed', () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-owner-inbox-counts-'))
    directories.push(directory)
    const db = new OrchestrationDb(join(directory, 'orchestration.db'))
    open.push(db)
    const add = (
      kind: 'question' | 'note',
      worktreeId: string | null,
      paneKey: string | null,
      orcaSessionId: string | null
    ) =>
      db.addOwnerInboxEntry({
        kind,
        asker: { worktreeId, paneKey, orcaSessionId, processIncarnation: null },
        title: 'Merge now?',
        body: ''
      })
    add('question', 'wt_1', 'tab_a:pane-1', null)
    add('note', 'wt_1', 'tab_a:pane-1', null)
    add('question', 'wt_1', 'tab_b:pane-2', 'chat_root')
    add('question', 'wt_1', 'tab_c:pane-3', 'chat_root')
    add('question', null, null, null)
    const read = add('note', 'wt_1', 'tab_a:pane-1', null)
    db.markOwnerInboxNoteRead(read.id)

    const counts = countOpenOwnerInboxEntries(db)
    expect(counts).toHaveLength(3)
    expect(counts).toEqual(
      expect.arrayContaining([
        { worktreeId: 'wt_1', paneKey: 'tab_a:pane-1', orcaSessionId: null, count: 2 },
        { worktreeId: 'wt_1', paneKey: null, orcaSessionId: 'chat_root', count: 2 },
        { worktreeId: null, paneKey: null, orcaSessionId: null, count: 1 }
      ])
    )
  })
})
