import { describe, expect, it } from 'vitest'
import type { InboxSourceLevel } from '../../../../shared/owner-inbox/inbox-source-filter'
import { inboxEntrySource, type InboxPlace, type InboxSourceLookup } from './all-owner-feed-items'
import type { InboxHost } from './inbox-hosts'

const local: InboxHost = { hostId: 'local', target: { kind: 'local' }, name: null }
const box: InboxHost = {
  hostId: 'runtime:box',
  target: { kind: 'environment', environmentId: 'box' },
  name: 'Box'
}

const project = { key: 'repo:r-1', label: 'App' }
const entry = { worktreeId: 'wt-1', paneKey: null, orcaSessionId: null }

const lookupAt = (level: InboxSourceLevel, place: InboxPlace): InboxSourceLookup => ({
  level,
  place: () => place,
  homeBot: () => null,
  sessionName: () => null,
  chatRoot: (sessionId) => sessionId,
  chat: () => null,
  startLabel: () => '',
  noWorkspaceLabel: 'No workspace'
})

describe('an Inbox source on two computers', () => {
  it('is two sources for a project with no group, and one for a group of the owner', () => {
    const keys = (place: InboxPlace) =>
      [local, box].map(
        (host) => inboxEntrySource({ entry, host }, lookupAt('group', place)).source.key
      )

    expect(keys({ group: project, project, workspace: project })).toEqual([
      'repo:r-1',
      'repo:r-1\0runtime:box'
    ])
    const group = { key: 'group:g-1', label: 'Platform' }
    expect(keys({ group, project, workspace: project })).toEqual(['group:g-1', 'group:g-1'])
  })
})
