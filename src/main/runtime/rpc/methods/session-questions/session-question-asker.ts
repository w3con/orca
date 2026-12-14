// Who is asking: the agent session the host verified, never a name the request carries.
import type { SessionBoardAsker } from '../../../orchestration/db/session-board/session-board-entry-rows'
import { sessionCallerOf } from '../../../orchestration/addressing/orchestration-caller-identity'
import { InvalidArgumentError, type RpcContext } from '../../core'
import { handTypedTerminalAskerOf } from './session-question-hand-typed-asker'

const AGENT_SESSIONS_ONLY =
  'Questions and notes come only from an agent running in an Orca terminal pane or chat. Run this command from inside the agent (for example, Claude started in an Orca terminal), not from a plain shell. WSL terminals are not supported yet.'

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
  const handTyped = await handTypedTerminalAskerOf(
    runtime,
    context.orchestrationCompatibilityEvidence
  )
  if (handTyped) {
    return handTyped
  }
  throw new InvalidArgumentError(AGENT_SESSIONS_ONLY)
}
