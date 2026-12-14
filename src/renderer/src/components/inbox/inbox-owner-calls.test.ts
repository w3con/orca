import { describe, expect, it } from 'vitest'
import type { OwnerInboxEntry } from '../../../../shared/owner-inbox/owner-inbox-entry'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { InboxHost } from './inbox-hosts'
import { groupByInboxHost, onEachInboxHost } from './inbox-owner-calls'

const local: InboxHost = { hostId: 'local', target: { kind: 'local' }, name: null }
const server: InboxHost = {
  hostId: 'runtime:box',
  target: { kind: 'environment', environmentId: 'box' },
  name: 'Box'
}
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: grouping reads only the id.
const entry = (id: string) => ({ id }) as OwnerInboxEntry

describe('an owner action over entries from several inboxes', () => {
  it('sends each host only its own ids, the same id on two inboxes to each, and keeps a refusal to its host', async () => {
    const calls: [RuntimeClientTarget, readonly string[]][] = []
    const outcome = await onEachInboxHost(
      groupByInboxHost([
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
