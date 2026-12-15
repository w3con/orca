import { describe, expect, it } from 'vitest'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { InboxSourceLevel } from '../../../../shared/owner-inbox/inbox-source-filter'
import { inboxEntrySource, type InboxPlace, type InboxSourceLookup } from './all-owner-feed-items'
import type { InboxHost } from './inbox-hosts'
import type { AppState } from '@/store/types'
import {
  selectInboxPlace,
  selectInboxSourceKeyLabel,
  type InboxPlaceState
} from './inbox-source-label'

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

  it('names a folder workspace by the computer that holds it, not the first of its id', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: naming a folder reads only these fields.
    const state = {
      repos: [],
      worktreesByRepo: {},
      projectGroups: [],
      folderWorkspaces: [
        { id: 'f-1', name: 'Notes', projectGroupId: 'none', executionHostId: 'local' },
        {
          id: 'f-1',
          name: 'Notes on the box',
          projectGroupId: 'none',
          executionHostId: 'runtime:box'
        }
      ]
    } as unknown as InboxPlaceState

    expect(selectInboxPlace(state, folderWorkspaceKey('f-1'), 'runtime:box')?.workspace.label).toBe(
      'Notes on the box'
    )
    expect(selectInboxPlace(state, folderWorkspaceKey('f-1'))?.workspace.label).toBe('Notes')
  })

  it('names a project by the computer that registers it when two computers share its id', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: naming a project reads only these fields.
    const state = {
      projectGroups: [],
      repos: [
        { id: 'r-1', displayName: 'App' },
        { id: 'r-1', displayName: 'App on the box', executionHostId: 'runtime:box' }
      ]
    } as unknown as AppState

    expect(selectInboxSourceKeyLabel(state, [], 'repo:r-1\0runtime:box')).toBe('App on the box')
    expect(selectInboxSourceKeyLabel(state, [], 'repo:r-1')).toBe('App')
  })
})
