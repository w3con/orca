import { describe, expect, it } from 'vitest'
import {
  inboxSourceKey,
  inboxSourceKeyOnHost,
  parseInboxSourceKey,
  type InboxSourceRef
} from './inbox-source-key'

describe('an Inbox source key', () => {
  it('keeps the text saved filters hold, and reads back what it names', () => {
    const keys: [InboxSourceRef, string][] = [
      [{ kind: 'group', id: 'g-1', hostId: 'local' }, 'group:g-1'],
      [{ kind: 'repo', id: 'r-1', hostId: 'runtime:box' }, 'repo:r-1\0runtime:box'],
      [{ kind: 'folder', id: 'f-1', hostId: 'local' }, 'folder:f-1'],
      [{ kind: 'workspace', id: 'r-1::/src/app', hostId: 'local' }, 'workspace:r-1::/src/app'],
      [
        { kind: 'workspace', id: 'r-1::/src/app', hostId: 'runtime:box' },
        'workspace:r-1::/src/app\0runtime:box'
      ],
      [{ kind: 'none', hostId: 'local' }, 'none'],
      [{ kind: 'none', hostId: 'runtime:box' }, 'none\0runtime:box'],
      [{ kind: 'bot', id: 'b-1', hostId: 'local' }, 'bot:b-1'],
      [{ kind: 'bot', id: 'b-1', hostId: 'runtime:box' }, 'bot:b-1\0runtime:box'],
      [{ kind: 'session', id: 'chat:7' }, 'session:chat:7']
    ]
    for (const [ref, key] of keys) {
      expect(inboxSourceKey(ref)).toBe(key)
      expect(parseInboxSourceKey(key)).toEqual(ref)
    }
    expect(inboxSourceKeyOnHost('workspace:r-1::/src/app', 'runtime:box')).toBe(
      'workspace:r-1::/src/app\0runtime:box'
    )
    expect(inboxSourceKeyOnHost('session:chat:7', 'runtime:box')).toBe('session:chat:7')
    expect(['', 'nonsense', 'later:x', 'session:c\0runtime:box'].map(parseInboxSourceKey)).toEqual([
      null,
      null,
      null,
      null
    ])
  })
})
