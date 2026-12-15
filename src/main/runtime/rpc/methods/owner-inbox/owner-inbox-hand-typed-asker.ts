// Fallback for agents started by hand in an Orca terminal (no launch token): a recognized agent in the
// foreground of the pane the caller names, on this computer.
import type { OwnerInboxAsker } from '../../../orchestration/db/owner-inbox/owner-inbox-entry-rows'
import type { RpcContext } from '../../core'

export async function handTypedTerminalAskerOf(
  runtime: RpcContext['runtime'],
  evidence: RpcContext['orchestrationCompatibilityEvidence']
): Promise<OwnerInboxAsker | null> {
  const terminalHandle =
    typeof evidence?.terminalHandle === 'string' ? evidence.terminalHandle.trim() : ''
  const paneKey = typeof evidence?.paneKey === 'string' ? evidence.paneKey.trim() : ''
  if (!terminalHandle || !paneKey || evidence?.host !== undefined) {
    return null
  }
  const authority = runtime.getOrchestrationDispatchAuthority(terminalHandle)
  if (
    !authority?.ptyId ||
    !authority.processIncarnation ||
    authority.paneKey !== paneKey ||
    authority.hostScope.kind !== 'local'
  ) {
    return null
  }
  // Secondary heuristic only: rows can be posted by any shell with the runtime-wide hook token and they outlive the agent.
  if (runtime.getAgentStatusRowsForPane(paneKey).length === 0) {
    return null
  }
  // Heuristic: a recognized agent is the target pane's foreground; this checks the pane, not the caller.
  const agent = await runtime.identifyLiveTerminalAgent(terminalHandle)
  if (!agent) {
    return null
  }
  // The PTY may have been replaced during the await.
  const current = runtime.getOrchestrationDispatchAuthority(terminalHandle)
  if (
    current?.processIncarnation !== authority.processIncarnation ||
    current?.paneKey !== paneKey
  ) {
    return null
  }
  return {
    worktreeId: runtime.getTerminalWorktreeIdForPaneKey(paneKey),
    paneKey,
    orcaSessionId: null,
    processIncarnation: authority.processIncarnation
  }
}
