// Who is asking: the agent session the host verified, never a name the request carries.
import type { SessionBoardAsker } from '../../../orchestration/db/session-board/session-board-entry-rows'
import { sessionCallerOf } from '../../../orchestration/addressing/orchestration-caller-identity'
import { InvalidArgumentError, type RpcContext } from '../../core'

const AGENT_SESSIONS_ONLY =
  'Questions and notes come only from an agent running in an Orca terminal pane or chat on this computer. Run this command from inside the agent (for example, Claude started in an Orca terminal), not from a plain shell. SSH and WSL terminals are not supported yet.'

/** A chat session by its canonical session, a terminal agent by its verified pane. */
export async function askerOf(
  context: Pick<
    RpcContext,
    'runtime' | 'orchestrationCaller' | 'orchestrationCompatibilityEvidence'
  >
): Promise<SessionBoardAsker> {
  const session = sessionCallerOf(context.orchestrationCaller)
  if (session) {
    return {
      worktreeId: session.workspaceId,
      paneKey: session.paneKey,
      orcaSessionId: session.orcaSessionId
    }
  }
  const { runtime } = context
  const terminal = runtime.verifyOrchestrationCompatibilityCaller(
    context.orchestrationCompatibilityEvidence,
    { currentRuntimeLaunchSufficient: true }
  )
  if (terminal) {
    return {
      worktreeId: runtime.getTerminalWorktreeIdForPaneKey(terminal.paneKey),
      paneKey: terminal.paneKey,
      orcaSessionId: null
    }
  }
  // Fallback for agents started by hand in an Orca terminal (no launch token).
  const result = await handTypedTerminalAskerOf(runtime, context.orchestrationCompatibilityEvidence)
  if (!result) {
    throw new InvalidArgumentError(AGENT_SESSIONS_ONLY)
  }
  return result
}

async function handTypedTerminalAskerOf(
  runtime: RpcContext['runtime'],
  evidence: RpcContext['orchestrationCompatibilityEvidence']
): Promise<SessionBoardAsker | null> {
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
  // Main proof: the PTY foreground is a recognized agent; the orca CLI itself is filtered out.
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
    orcaSessionId: null
  }
}
