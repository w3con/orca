// Whether the agent that proved itself earlier, as verifyOrchestrationCompatibilityCaller admits one, is
// still the one running in its pane: the same process, and the launch it proved.
import type {
  OrchestrationCompatibilityTerminalAuthority,
  RestoredOrchestrationAuthorityReceipt
} from './orchestration-compatibility-authority'

/** What an agent proved: its PTY process, and the hash of the launch token that proved its launch (null
 *  for a chat worker or a hand-typed agent, which have none). */
export type AskingAgentIdentity = { processIncarnation: string; launchTokenHash: string | null }

type AskingAgentReaders = {
  handleForPane: (paneKey: string) => string | null
  terminalOf: (handle: string) => OrchestrationCompatibilityTerminalAuthority | null
  launchEnded: (ptyId: string) => boolean
  restoredReceipt: (ptyId: string) => RestoredOrchestrationAuthorityReceipt | undefined
  attest: (candidate: {
    paneKey: string
    launchTokenHash: string
    connectionId: string | null
    terminalProvenance: 'restored'
  }) => { paneKey: string } | null
}

/**
 * The terminal handle of the agent `identity` proved, or null. A shell that outlives its agent keeps its
 * process, so the process alone cannot tell the agent from the next one started there; the launch can:
 * this runtime holds its token while the launch runs, and drops it when the launch ends. After a reattach
 * the runtime holds none, so, as for a live caller, the pane's restored authority and the hook server's
 * commitment to that token stand in, unless the launch is known to have ended.
 */
export function confirmAskingAgent(
  read: AskingAgentReaders,
  paneKey: string,
  identity: AskingAgentIdentity
): string | null {
  const handle = read.handleForPane(paneKey)
  const terminal = handle ? read.terminalOf(handle) : null
  if (!handle || !terminal || terminal.processIncarnation !== identity.processIncarnation) {
    return null
  }
  const proved = identity.launchTokenHash
  if (proved === null) {
    return handle
  }
  if (terminal.launchTokenHash !== null) {
    return terminal.launchTokenHash === proved ? handle : null
  }
  const receipt = read.restoredReceipt(terminal.ptyId)
  if (
    read.launchEnded(terminal.ptyId) ||
    receipt?.processIncarnation !== terminal.processIncarnation ||
    receipt.paneKey !== terminal.paneKey
  ) {
    return null
  }
  const attestation = read.attest({
    paneKey,
    launchTokenHash: proved,
    connectionId: terminal.hostScope.kind === 'ssh' ? terminal.hostScope.targetId : null,
    terminalProvenance: 'restored'
  })
  return attestation?.paneKey === terminal.paneKey ? handle : null
}
