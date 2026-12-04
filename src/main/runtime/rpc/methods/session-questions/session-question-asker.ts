// Who is asking: the agent session the host verified, never a name the request carries.
import type { SessionBoardAsker } from '../../../orchestration/db/session-board/session-board-entry-store'
import { sessionCallerOf } from '../../../orchestration/addressing/orchestration-caller-identity'
import { InvalidArgumentError, type RpcContext } from '../../core'

const AGENT_SESSIONS_ONLY =
  'Only an agent session asks questions, from its own Orca terminal pane or chat. Run this where the agent runs; your owner answers in Orca.'

/** A chat session by its canonical session, a terminal agent by its verified pane. */
export function askerOf(
  context: Pick<
    RpcContext,
    'runtime' | 'orchestrationCaller' | 'orchestrationCompatibilityEvidence'
  >
): SessionBoardAsker {
  const session = sessionCallerOf(context.orchestrationCaller)
  if (session) {
    return {
      worktreeId: session.workspaceId,
      paneKey: session.paneKey,
      orcaSessionId: session.orcaSessionId,
      terminalHandle: session.terminalHandle
    }
  }
  const { runtime } = context
  const terminal = runtime.verifyOrchestrationCompatibilityCaller(
    context.orchestrationCompatibilityEvidence,
    { currentRuntimeLaunchSufficient: true }
  )
  if (!terminal) {
    throw new InvalidArgumentError(AGENT_SESSIONS_ONLY)
  }
  return {
    worktreeId: runtime.getTerminalWorktreeIdForPaneKey(terminal.paneKey),
    paneKey: terminal.paneKey,
    orcaSessionId: null,
    terminalHandle: terminal.terminalHandle
  }
}
