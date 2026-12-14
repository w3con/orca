import { describe, expect, it } from 'vitest'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardHost } from './session-board-hosts'
import { groupByBoardHost, onEachBoardHost } from './session-board-owner-calls'

const local: SessionBoardHost = { hostId: 'local', target: { kind: 'local' }, name: null }
const server: SessionBoardHost = {
  hostId: 'runtime:box',
  target: { kind: 'environment', environmentId: 'box' },
  name: 'Box'
}
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: grouping reads only the id.
const entry = (id: string) => ({ id }) as SessionBoardEntry

describe('an owner action over entries from several boards', () => {
  it('sends each host only its own ids, the same id on two boards to each, and keeps a refusal to its host', async () => {
    const calls: [RuntimeClientTarget, readonly string[]][] = []
    const outcome = await onEachBoardHost(
      groupByBoardHost([
        { host: local, entry: entry('q-1') },
        { host: server, entry: entry('q-1') },
        { host: local, entry: entry('q-2') }
      ]),
      async (target, ids) => {
        calls.push([target, ids])
        if (target.kind === 'environment') {
          throw new Error('unreachable')
        }
        return ids.length
      }
    )
    expect(calls).toEqual([
      [{ kind: 'local' }, ['q-1', 'q-2']],
      [{ kind: 'environment', environmentId: 'box' }, ['q-1']]
    ])
    expect(outcome.done).toEqual([{ host: local, value: 2 }])
    expect(outcome.failed.map(({ host }) => host.hostId)).toEqual(['runtime:box'])
  })
})
