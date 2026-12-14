// Synthetic entries from a paired server for the Inbox fixtures, beside this computer's.
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import type { InboxPlace, InboxSourceLookup } from './all-owner-feed-items'
import { feedEntries, noReplies } from './inbox-feed-entries-fixture'
import { LOCAL_BOARD_HOST, type SessionBoardHost } from './session-board-hosts'
import type { HostedBoardEntry } from './use-all-workspaces-board'

export const onLocalHost = (entries: readonly SessionBoardEntry[]): HostedBoardEntry[] =>
  entries.map((entry) => ({ host: LOCAL_BOARD_HOST, entry }))

const SERVER: SessionBoardHost = {
  hostId: 'runtime:build-box',
  target: { kind: 'environment', environmentId: 'build-box' },
  name: 'build-box'
}
const WS_SERVER_ONLY = 'wt-infra:/srv/infra'
const infra = { key: 'repo:infra', label: 'Infra scripts' }
const INFRA: InboxPlace = {
  group: infra,
  project: infra,
  workspace: { key: `workspace:${WS_SERVER_ONLY}`, label: infra.label }
}

/** `lookup` that also knows the server's own workspace. */
export const withServerPlaces = (lookup: InboxSourceLookup): InboxSourceLookup => ({
  ...lookup,
  place: (id, hostId) => (id === WS_SERVER_ONLY ? INFRA : lookup.place(id, hostId))
})

// A twin of the local App workspace (same workspace id), sharing an id with a local question: ids are each
// board's own. Then a workspace only the server has.
export const serverEntries: HostedBoardEntry[] = [
  {
    host: SERVER,
    entry: {
      ...noReplies,
      title: 'Run the migration on the staging copy first?',
      createdAt: noReplies.createdAt - 12 * 60_000
    }
  },
  {
    host: SERVER,
    entry: {
      ...feedEntries[1],
      id: 'note-server',
      worktreeId: WS_SERVER_ONLY,
      orcaSessionId: null,
      title: 'The nightly backup finished',
      body: '',
      createdAt: noReplies.createdAt - 20 * 60_000
    }
  }
]
