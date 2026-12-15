import { afterEach, expect, it, vi } from 'vitest'
import { OrcaRuntimeService } from '../../../orca-runtime'
import { OrchestrationDb } from '../orchestration-db'
import type { OwnerInboxRetention } from './orchestration-db-maintenance'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 5, 1)

class Runtime extends OrcaRuntimeService {
  constructor(private readonly days: number | null) {
    super(null)
  }

  protected override ownerInboxRetention(): OwnerInboxRetention {
    return { days: () => this.days, deleted: () => {} }
  }
}

type ColdRuntime = {
  orchestrationDbServicesStarted: boolean
  orchestrationDbMaintenance: { stop(): Promise<void> } | undefined
}

function asCold(runtime: Runtime): ColdRuntime {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test reaches private fields of RuntimeOrchestrationDatabaseAccess on the real runtime.
  return runtime as unknown as ColdRuntime
}

const started: { runtime: Runtime; db: OrchestrationDb }[] = []

afterEach(async () => {
  for (const { runtime, db } of started.splice(0)) {
    await asCold(runtime).orchestrationDbMaintenance?.stop()
    db.close()
  }
  vi.useRealTimers()
})

/** Starts the runtime's maintenance over an open entry 400 days old and entries read `readDaysAgo` days ago; which remain. */
async function prunedAfterStart(days: number | null, readDaysAgo: number[]) {
  vi.useFakeTimers({ now: NOW })
  const db = new OrchestrationDb(':memory:')
  const add = (title: string, closedDaysAgo: number | null) => {
    const asker = {
      worktreeId: 'wt_1',
      paneKey: null,
      orcaSessionId: null,
      processIncarnation: null
    }
    const note = db.addOwnerInboxEntry({ kind: 'note', asker, title, body: '' })
    if (closedDaysAgo !== null) {
      db.markOwnerInboxNoteRead(note.id)
    }
    const at = NOW - (closedDaysAgo ?? 400) * DAY
    db.db
      .prepare(
        'UPDATE owner_inbox_entries SET created_at = ?, updated_at = ?, closed_at = ? WHERE id = ?'
      )
      .run(at, at, closedDaysAgo === null ? null : at, note.id)
    return note.id
  }
  const ids = [
    add('Still waiting', null),
    ...readDaysAgo.map((ago) => add(`Read ${ago}d ago`, ago))
  ]
  const runtime = new Runtime(days)
  started.push({ runtime, db })
  runtime.setOrchestrationDb(db)
  asCold(runtime).orchestrationDbServicesStarted = false
  runtime.getOrchestrationDb()
  await vi.advanceTimersByTimeAsync(61_000)
  return ids.map((id) => db.getOwnerInboxEntry(id) !== undefined)
}

it('the runtime maintenance pass deletes archived entries past the retention, never open ones', async () => {
  expect(await prunedAfterStart(30, [31, 29])).toEqual([true, false, true])
})

it('keeps the whole archive when retention is Never', async () => {
  expect(await prunedAfterStart(null, [31, 29, 400])).toEqual([true, true, true, true])
})
