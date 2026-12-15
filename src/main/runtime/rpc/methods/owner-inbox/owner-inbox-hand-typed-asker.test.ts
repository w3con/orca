import { describe, expect, it } from 'vitest'
import type { RpcContext } from '../../core'
import { askerOf } from './owner-inbox-asker'

const PANE_A = 'tab_a:11111111-1111-4111-8111-111111111111'
const PANE_B = 'tab_b:22222222-2222-4222-8222-222222222222'
const TERM = 'term_hand'

describe('hand-typed agent in a terminal pane (no launch token)', () => {
  function handTypedContext(foreground: string | null, claimedPaneKey: string) {
    // The terminal is always in PANE_A; the caller may claim another pane.
    const authority = {
      ptyId: 'pty_h',
      processIncarnation: 'pty_h:inc_h',
      paneKey: PANE_A,
      hostScope: { kind: 'local', hostId: 'local' }
    }
    const runtime = {
      verifyOrchestrationCompatibilityCaller: () => null,
      getOrchestrationDispatchAuthority: () => authority,
      identifyLiveTerminalAgent: () => Promise.resolve(foreground),
      getAgentStatusRowsForPane: () => [
        { paneKey: PANE_A, agentType: 'claude', model: 'claude-sonnet-4-5', receivedAt: 1 },
        { paneKey: PANE_A, agentType: 'claude', model: 'claude-opus-5-5', receivedAt: 2 }
      ],
      getTerminalWorktreeIdForPaneKey: () => 'wt_1'
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double carrying only the fields the code under test reads.
    return {
      orchestrationCompatibilityEvidence: { terminalHandle: TERM, paneKey: claimedPaneKey },
      runtime
    } as unknown as RpcContext
  }

  it.each([
    ['foreground is null (plain shell running orca)', null, PANE_A, false],
    ['claude is the foreground in its own pane', 'claude', PANE_A, true],
    ['claude is the foreground but the claimed pane is another', 'claude', PANE_B, false]
  ] as const)('%s', async (_, foreground, claimedPaneKey, accepted) => {
    const asking = askerOf(handTypedContext(foreground, claimedPaneKey))
    await (accepted
      ? expect(asking).resolves.toEqual({
          worktreeId: 'wt_1',
          paneKey: claimedPaneKey,
          orcaSessionId: null,
          processIncarnation: 'pty_h:inc_h',
          agent: 'claude',
          model: 'claude-opus-5-5'
        })
      : expect(asking).rejects.toThrow('Questions and notes come only from an agent'))
  })
})
